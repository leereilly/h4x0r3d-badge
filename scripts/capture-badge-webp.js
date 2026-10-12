// Start Vite on 5173, then run: node scripts/capture-badge-webp.js
// If Playwright is already installed elsewhere (including the MCP cache), set
// PLAYWRIGHT_MODULE to its index.mjs. Requires Chrome and libwebp's img2webp.
import { spawn, execFileSync } from "node:child_process";
import { mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || "playwright");
const scratch = path.resolve(".badge-capture");
const output = path.resolve("public/images/badge-doom-spin.webp");
const chromePath = process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = Number(process.env.CAPTURE_CDP_PORT || 9223);
const frames = 240;
await mkdir(scratch, { recursive: true });
await mkdir(path.dirname(output), { recursive: true });
const chrome = spawn(chromePath, [
  "--headless=new", "--no-first-run", "--no-default-browser-check",
  "--enable-unsafe-swiftshader", "--disable-background-timer-throttling",
  "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
  `--user-data-dir=${path.join(scratch, "browser")}`,
  `--remote-debugging-port=${port}`, "about:blank",
], { stdio: "ignore" });
let browser;
try {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (chrome.exitCode !== null) throw new Error("Chrome exited before CDP was ready");
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) break;
    } catch {}
    if (attempt === 99) throw new Error("Chrome CDP did not start");
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const context = await browser.newContext({
    viewport: { width: 800, height: 800 }, deviceScaleFactor: 1,
    reducedMotion: "reduce", colorScheme: "light",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.addInitScript(() => localStorage.setItem("h4x0r3d-theme", "light"));
  await page.goto("http://127.0.0.1:5173/");
  await page.addStyleTag({ content: `
    .stage { position:fixed!important; inset:0!important; width:800px!important;
      height:800px!important; border:0!important; }
    .controls,.loading-overlay { display:none!important; }
  ` });
  await page.evaluate(async () => {
    const { DoomScreen } = await import("/src/three/DoomScreen.ts");
    const present = DoomScreen.prototype.present;
    DoomScreen.prototype.present = function () {
      window.__captureDoom = this;
      return present.call(this);
    };
  });
  await page.waitForFunction(() => !!window.__captureDoom?.engine);
  await page.waitForTimeout(10000);
  if (await page.locator("#badge-edition").inputValue() !== "2026") {
    throw new Error("The default badge must be 2026");
  }
  const direction = await page.evaluate(async () => {
    const fiber = await import("/node_modules/.vite/deps/@react-three_fiber.js");
    const state = [...fiber._roots.values()][0].store.getState();
    window.__captureState = state;
    return { before: Math.atan2(state.camera.position.x, state.camera.position.z) };
  });
  await page.mouse.move(350, 400);
  await page.mouse.down();
  await page.mouse.move(450, 400, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(1000);
  direction.after = await page.evaluate(() => {
    const state = window.__captureState;
    const yaw = Math.atan2(state.camera.position.x, state.camera.position.z);
    state.controls.reset();
    state.controls.enableDamping = false;
    state.controls.enabled = false;
    state.controls.update();
    return yaw;
  });
  if (!(direction.after < direction.before)) throw new Error("Unexpected rightward swipe direction");
  await page.evaluate(() => {
    const state = window.__captureState, doom = window.__captureDoom;
    clearTimeout(doom.timer);
    state.setFrameloop("never");
    state.setDpr(1);
    state.setSize(800, 800);
    let screen;
    state.scene.traverse(object => {
      if (object.material?.map?.image?.width === 320 &&
          object.material.map.image.height === 200) screen = object;
    });
    if (!screen) throw new Error("Native Doom texture not found");
    const rig = screen.parent.parent.parent;
    if (rig.parent !== state.scene) throw new Error("Unexpected badge rig hierarchy");
    const shadowGroups = state.scene.children.filter(object =>
      object.isGroup && object.children.some(child => child.isOrthographicCamera) &&
      object.children.some(child => child.isMesh && child.geometry.type === "PlaneGeometry" &&
        child.material.isMeshBasicMaterial));
    if (shadowGroups.length !== 1) throw new Error("Expected one contact-shadow group");
    // ContactShadows resets its group's visibility each frame; hide the plane instead.
    const shadowPlane = shadowGroups[0].children.find(child => child.isMesh);
    shadowPlane.visible = false;
    window.__capture = { state, doom, screen, rig, now: 0 };
    doom.clock.reset(0);
    // Only the capture page's clock changes; the original tick loop still
    // drains native events and expands the actual WASM framebuffer.
    Object.defineProperty(performance, "now", {
      configurable: true, value: () => window.__capture.now,
    });
  });
  const samples = [];
  for (let frame = 0; frame < frames; frame++) {
    const capture = await page.evaluate(frame => {
      const c = window.__capture, e = c.doom.engine;
      c.now = frame * 1000 / 30;
      if (frame) {
        c.doom.tickLoop();
        clearTimeout(c.doom.timer);
      }
      c.rig.rotation.y = 2 * Math.PI * frame / 240;
      c.state.advance(c.now / 1000, true);
      const png = c.state.gl.domElement.toDataURL("image/png").split(",")[1];
      const data = c.screen.material.map.image.data;
      let hash = 2166136261;
      for (const value of data) hash = Math.imul(hash ^ value, 16777619) >>> 0;
      const playerPresent = e.wasmdoom_snapshot_player();
      const player = new DataView(e.memory.buffer, e.wasmdoom_player_snapshot_ptr(), 164);
      return {
        png, hash, playerPresent,
        player: [player.getInt32(128, true), player.getInt32(132, true)],
        yaw: c.rig.rotation.y,
      };
    }, frame);
    if (!capture.playerPresent) throw new Error(`Frame ${frame} is not gameplay`);
    await writeFile(path.join(scratch, `frame-${String(frame).padStart(3, "0")}.png`),
      Buffer.from(capture.png, "base64"));
    delete capture.png;
    samples.push(capture);
    if (frame % 60 === 0) console.log(`Captured ${frame}/${frames}`);
  }
  if (errors.length) throw new Error(errors.join("\n"));
  const framebufferChanges = new Set(samples.map(sample => sample.hash)).size;
  const playerPositions = new Set(samples.map(sample => sample.player.join(","))).size;
  if (framebufferChanges < 200 || playerPositions < 100) {
    throw new Error("Doom demo did not advance during capture");
  }
  // WebP durations use integer milliseconds: explicitly distribute the
  // 33/34ms cadence, including the last frame, for an exact 8000ms loop.
  const encode = ["-loop", "0", "-lossy", "-q", "82", "-m", "4"];
  for (let frame = 0; frame < frames; frame++) {
    encode.push("-d",
      String(Math.round((frame + 1) * 1000 / 30) - Math.round(frame * 1000 / 30)),
      path.join(scratch, `frame-${String(frame).padStart(3, "0")}.png`));
  }
  execFileSync("img2webp", [...encode, "-o", output], { stdio: "ignore" });
  console.log(JSON.stringify({
    output, width: 800, height: 800, frames, durationMs: 8000,
    theme: "light", edition: "2026", yaw: "positive 2π; matches verified rightward swipe",
    direction, framebufferChanges, playerPositions,
    samples: [0, 30, 60, 120, 180, 210, 239].map(frame => ({ frame, ...samples[frame] })),
  }, null, 2));
  if (process.env.KEEP_CAPTURE_FRAMES === "1") {
    await writeFile(path.join(scratch, "validation.json"), JSON.stringify({ direction, samples }, null, 2));
  }
} finally {
  if (browser) await browser.close();
  if (chrome.exitCode === null) {
    const stopped = new Promise(resolve => chrome.once("exit", resolve));
    chrome.kill("SIGTERM");
    await stopped;
  }
  if (process.env.KEEP_CAPTURE_FRAMES !== "1") await rm(scratch, { recursive: true, force: true });
}
