// Run this function with Playwright's browser_run_code tool after npm run preview.
// All inspection hooks exist only in the isolated test browser, never in the app.
async (parentPage) => {
  const context = await parentPage.context().browser().newContext({
    viewport: { width: 1440, height: 1080 }, deviceScaleFactor: 2, reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = [], warnings = [], requests = [], evidence = {};
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  page.on("pageerror", error => errors.push(String(error)));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
    if (message.type() === "warning") warnings.push(message.text());
  });
  page.on("request", request => requests.push(request.url()));
  await page.addInitScript(() => {
    window.__doomTest = { events: [], ticks: 0, sounds: 0, soundEnergy: 0, ready: false };
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = async function (...args) {
      const result = await instantiate.apply(this, args);
      const engine = result.instance?.exports;
      if (!engine?.wasmdoom_tick) return result;
      window.__doomTest.engine = engine;
      const exports = { ...engine };
      exports.wasmdoom_tick = () => { window.__doomTest.ticks++; return engine.wasmdoom_tick(); };
      exports.wasmdoom_events_clear = () => {
        const length = engine.wasmdoom_events_len();
        const view = new DataView(engine.memory.buffer, engine.wasmdoom_events_ptr(), length);
        for (let offset = 0; offset + 4 <= length;) {
          const tag = view.getUint16(offset, true), size = view.getUint16(offset + 2, true);
          if (offset + 4 + size > length) break;
          window.__doomTest.events.push({
            tag,
            values: Array.from({ length: Math.floor(size / 4) }, (_, i) => view.getInt32(offset + 4 + i * 4, true)),
          });
          offset += 4 + size;
        }
        engine.wasmdoom_events_clear();
      };
      return { module: result.module, instance: { exports } };
    };
    const NativeContext = AudioContext;
    window.AudioContext = class extends NativeContext {
      constructor(...args) {
        super(...args);
        window.__doomTest.audio = this;
        window.__doomTest.analyser = this.createAnalyser();
      }
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (destination, ...args) {
      const test = window.__doomTest;
      if (destination === test.audio?.destination && this !== test.analyser) {
        if (!test.connected) { connect.call(test.analyser, destination); test.connected = true; }
        connect.call(this, test.analyser);
        return destination;
      }
      return connect.call(this, destination, ...args);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.__doomTest.sounds++;
      if (this.buffer) {
        for (const sample of this.buffer.getChannelData(0)) window.__doomTest.soundEnergy += sample * sample;
      }
      return start.apply(this, args);
    };
    const Worklet = AudioWorkletNode;
    window.AudioWorkletNode = class extends Worklet {
      constructor(...args) {
        super(...args);
        this.port.addEventListener("message", ({ data }) => {
          if (data.ready) window.__doomTest.ready = true;
        });
        this.port.start();
      }
    };
  });
  const snapshot = () => page.evaluate(() => {
    const e = window.__doomTest.engine;
    e.wasmdoom_snapshot_settings(); e.wasmdoom_snapshot_player();
    const s = new DataView(e.memory.buffer, e.wasmdoom_settings_ptr(), 52);
    const p = new DataView(e.memory.buffer, e.wasmdoom_player_snapshot_ptr(), 164);
    return {
      state: s.getInt32(0, true), episode: s.getInt32(4, true), map: s.getInt32(8, true),
      menu: s.getInt32(40, true), weapon: p.getInt32(12, true), ammo: p.getInt32(72, true),
      x: p.getInt32(128, true) / 65536, y: p.getInt32(132, true) / 65536,
      angle: p.getUint32(140, true) / 4294967296 * 360, health: p.getInt32(0, true),
    };
  });
  const hold = async (key, ms, settle = 250) => {
    await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key);
    await page.waitForTimeout(settle);
  };
  try {
    await page.goto("http://127.0.0.1:4173/");
    await page.waitForFunction(() => window.__doomTest.ticks > 2);
    assert((await snapshot()).state === 3, "Authentic title did not start");
    await page.screenshot({ path: ".playwright-mcp/doom-validated-title.png" });
    await page.locator("canvas").click();
    for (const key of ["Escape", "Enter", "Enter", "Enter"]) {
      await page.keyboard.press(key); await page.waitForTimeout(150);
    }
    await page.waitForTimeout(4000); // Original melt wipe freezes simulation until complete.
    const start = await snapshot();
    assert(start.state === 0 && start.episode === 1 && start.map === 1, "Menu did not start E1M1");
    await hold("1", 120, 1000);
    assert((await snapshot()).weapon === 0, "Owned fist selection failed");
    await page.keyboard.press("2"); await page.waitForTimeout(1200);
    assert((await snapshot()).weapon === 1, "Short-tap pistol selection failed");
    const initialAmmo = (await snapshot()).ammo;
    await hold("Space", 1100);
    assert((await snapshot()).ammo < initialAmmo, "Real pistol firing did not consume ammo");
    await page.waitForFunction(() => window.__doomTest.ready);
    evidence.audio = await page.evaluate(() => {
      const t = window.__doomTest, pcm = new Float32Array(t.analyser.fftSize);
      t.analyser.getFloatTimeDomainData(pcm);
      return { state: t.audio.state, musicWorkletReady: t.ready, sfxVoices: t.sounds,
        sfxEnergy: t.soundEnergy, rms: Math.sqrt(pcm.reduce((sum, v) => sum + v * v, 0) / pcm.length) };
    });
    assert(evidence.audio.rms > 0 && evidence.audio.sfxEnergy > 0, "Original music / SFX were silent");
    const t0 = await page.evaluate(() => window.__doomTest.ticks);
    await page.waitForTimeout(1000);
    evidence.ticksPerSecond = await page.evaluate(() => window.__doomTest.ticks) - t0;
    assert(evidence.ticksPerSecond >= 32 && evidence.ticksPerSecond <= 38, "Engine clock is not independent 35 Hz");
    const startWalk = await snapshot();
    await hold("w", 250, 650);
    const walked = await snapshot();
    await hold("s", 450, 650);
    const backed = await snapshot();
    assert(backed.y < walked.y, "Backward movement failed");
    await page.keyboard.down("ShiftLeft"); await hold("w", 250, 650); await page.keyboard.up("ShiftLeft");
    const ran = await snapshot();
    assert(ran.y - backed.y > walked.y - startWalk.y, "Shift did not increase movement speed");
    const strafeStart = await snapshot();
    await hold("a", 250, 650);
    const left = await snapshot();
    await hold("d", 500, 650);
    const right = await snapshot();
    assert(left.x < strafeStart.x && right.x > left.x, "A/D strafing failed");
    evidence.movement = { walk: walked.y - startWalk.y, run: ran.y - backed.y, left: left.x, right: right.x };
    const beforeAlias = await snapshot();
    await page.keyboard.down("w"); await page.keyboard.down("ArrowUp");
    await page.waitForTimeout(300); await page.keyboard.up("w");
    await page.waitForTimeout(300); await page.keyboard.up("ArrowUp");
    await page.waitForTimeout(800);
    const afterAlias = await snapshot();
    assert(afterAlias.y > beforeAlias.y + 60, `Movement aliases released prematurely: ${JSON.stringify({ beforeAlias, afterAlias })}`);
    await page.keyboard.down("w");
    await page.waitForTimeout(250);
    await page.locator("button[aria-label='Reset the camera view']").focus();
    await page.keyboard.up("w"); await page.waitForTimeout(1300);
    const unfocused = await snapshot(); await page.waitForTimeout(700);
    const still = await snapshot();
    assert(Math.abs(still.y - unfocused.y) < 1, "Focus loss left movement stuck");
    evidence.focusReleased = true;
    await page.locator("canvas").click();
    const originalAngle = (await snapshot()).angle;
    await page.keyboard.down("ArrowRight"); await page.waitForTimeout(200);
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.keyboard.up("ArrowRight"); await page.waitForTimeout(100);
    const blurAngle = (await snapshot()).angle; await page.waitForTimeout(200);
    assert((await snapshot()).angle === blurAngle, "Window blur left turning stuck");
    evidence.blurReleased = true;
    await hold("ArrowLeft", 200, 150);
    assert(Math.abs((await snapshot()).angle - originalAngle) < 5, "Left turn failed to restore right turn");
    // Headless Chromium keeps documents visible. Exercise the browser listener explicitly.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    const hiddenTicks = await page.evaluate(() => window.__doomTest.ticks);
    await page.waitForTimeout(1200);
    assert(await page.evaluate(() => window.__doomTest.ticks) === hiddenTicks, "Hidden game kept ticking");
    assert(await page.evaluate(() => window.__doomTest.audio.state) === "suspended", "Hidden audio not suspended");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, value: false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.waitForTimeout(1200);
    const resumedTicks = await page.evaluate(() => window.__doomTest.ticks) - hiddenTicks;
    assert(resumedTicks > 0 && resumedTicks <= 45, "Resume accumulated a hidden backlog");
    evidence.visibilityListener = { simulated: true, resumedTicks };
    const beforeDrag = await snapshot();
    const bounds = await page.locator("canvas").boundingBox();
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + bounds.height * 0.20, y + 30, { steps: 15 });
    await page.mouse.up(); await page.waitForTimeout(500);
    await page.screenshot({ path: ".playwright-mcp/doom-validated-perspective.png" });
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + bounds.height * 0.39, y, { steps: 20 });
    await page.mouse.up(); await page.waitForTimeout(500);
    await page.screenshot({ path: ".playwright-mcp/doom-validated-backside.png" });
    assert((await snapshot()).angle === beforeDrag.angle, "Pointer rotation affected game aim");
    assert(await page.evaluate(() => document.pointerLockElement === null), "Game unexpectedly pointer-locked");
    await page.locator("canvas").dblclick(); await page.waitForTimeout(1500);
    const afterReset = await snapshot();
    assert(afterReset.x === beforeDrag.x && afterReset.y === beforeDrag.y, "Camera reset restarted or moved DOOM");
    await page.screenshot({ path: ".playwright-mcp/doom-validated-front-reset.png" });
    evidence.rotationIndependent = true;
    evidence.highDpi = await page.evaluate(() => ({
      dpr: devicePixelRatio, buffer: [document.querySelector("canvas").width, document.querySelector("canvas").height],
      css: [document.querySelector("canvas").clientWidth, document.querySelector("canvas").clientHeight],
    }));
    // Restart through the authentic menu for a repeatable, keyboard-only door route.
    for (const key of ["Escape", "Enter", "Enter", "Enter"]) {
      await page.keyboard.press(key); await page.waitForTimeout(150);
    }
    await page.waitForTimeout(4000);
    let routePosition = await snapshot();
    assert(Math.abs(routePosition.x - 1056) < 1 && Math.abs(routePosition.y + 3616) < 1,
      `New Game did not reset to E1M1 spawn: ${JSON.stringify(routePosition)}`);
    // Entrance is x1216..1344 at y-2880; first door is x1536, y-2560..-2432.
    await hold("w", 1100, 400);
    await hold("d", 650, 400);
    await hold("w", 2000, 400);
    await hold("d", 150, 350);
    await hold("w", 550, 400);
    routePosition = await snapshot();
    assert(routePosition.y > -2650, `Could not reach starting corridor: ${JSON.stringify(routePosition)}`);
    await hold("ArrowRight", 680, 150);
    await hold("w", 500, 350);
    await hold("a", 250, 350);
    await hold("w", 500, 350);
    await hold("e", 150, 600);
    let doors = await page.evaluate(() => window.__doomTest.events.filter(e => e.tag === 161));
    if (!doors.length) {
      await hold("a", 150, 250);
      await hold("w", 250, 250);
      await hold("e", 150, 600);
      doors = await page.evaluate(() => window.__doomTest.events.filter(e => e.tag === 161));
    }
    assert(doors.some(door => door.values[2] === 1), `E did not open actual E1M1 door at ${JSON.stringify(await snapshot())}`);
    evidence.door = doors;
    await page.screenshot({ path: ".playwright-mcp/doom-validated-door-open.png" });
    const events = await page.evaluate(() => window.__doomTest.events);
    evidence.gameplayEvents = events.filter(e => [101, 120, 121].includes(e.tag));
    assert(events.some(e => e.tag === 20) && events.some(e => e.tag === 21), "Music is not from WAD GENMIDI/MUS");
    assert(requests.every(url => new URL(url).origin === "http://127.0.0.1:4173"), "External runtime request");
    assert(errors.length === 0, `Browser errors: ${errors.join("; ")}`);
    evidence.console = { errors, warnings };
    evidence.localAssets = requests.filter(url => /doom\/|worklet|\.glb/.test(url));
    return evidence;
  } finally {
    await context.close();
  }
}
