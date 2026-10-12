// Run against Vite :5173. Fixtures verify lifecycle, not streamed media.
// The final isolated, unmocked probe reports real YouTube availability honestly.
async (parentPage) => {
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const context = await parentPage.context().browser().newContext({
    viewport: { width: 1440, height: 1080 }, reducedMotion: "reduce",
  });
  await context.addInitScript(() => {
    window.__videoTest = { players: [], destroyed: 0, pauses: 0, ticks: 0, engines: 0, audio: [] };
    window.YT = { Player: class {
      constructor(iframe, { events }) {
        this.iframe = iframe; this.events = events;
        window.__videoTest.players.push(this);
        queueMicrotask(() => events.onReady());
      }
      pauseVideo() { window.__videoTest.pauses++; }
      destroy() { this.iframe.remove(); window.__videoTest.destroyed++; }
    } };
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = async (...args) => {
      const result = await instantiate(...args), engine = result.instance?.exports;
      if (!engine?.wasmdoom_tick) return result;
      window.__videoTest.engines++;
      return { module: result.module, instance: { exports: {
        ...engine, wasmdoom_tick: () => { window.__videoTest.ticks++; return engine.wasmdoom_tick(); },
      } } };
    };
    const Audio = AudioContext;
    window.AudioContext = class extends Audio {
      constructor(...args) { super(...args); window.__videoTest.audio.push(this); }
    };
  });
  await context.route("https://www.youtube-nocookie.com/embed/**", route => route.fulfill({
    contentType: "text/html", body: "<html style='background:black'><title>Embed fixture</title></html>",
  }));
  const page = await context.newPage(), errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  try {
    await page.goto("http://127.0.0.1:5173/");
    await page.waitForFunction(() => window.__videoTest.ticks > 5);
    assert(await page.locator("iframe").count() === 0, "YouTube loaded before activation");
    await page.locator("canvas").click();
    await page.waitForFunction(() => window.__videoTest.audio.some(context => context.state === "running"));
    const engineCount = await page.evaluate(() => window.__videoTest.engines);
    await page.getByRole("button", { name: "Play Never Gonna Give You Up on badge" }).focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector(".badge-video iframe");
    const source = await page.locator(".badge-video iframe").getAttribute("src");
    assert(new URL(source).searchParams.get("autoplay") === "0", "Reduced motion requested autoplay");
    await page.waitForFunction(() => window.__videoTest.audio.every(context => context.state !== "running"));
    const pausedTicks = await page.evaluate(() => window.__videoTest.ticks);
    await page.locator("canvas").focus();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("Space");
    await page.waitForTimeout(350);
    assert(pausedTicks === await page.evaluate(() => window.__videoTest.ticks), "Hidden DOOM received video-mode input");
    const players = await page.evaluate(() => window.__videoTest.players.length);
    await page.getByRole("combobox", { name: "Badge edition" }).selectOption("2025");
    await page.waitForTimeout(500);
    assert(players === await page.evaluate(() => window.__videoTest.players.length), "Edition switch recreated YouTube");
    await page.evaluate(async () => {
      const fiber = await import("/node_modules/.vite/deps/@react-three_fiber.js");
      const state = [...fiber._roots.values()][0].store.getState();
      window.__videoTest.state = state;
      state.camera.position.set(0, 0.5, -26);
      state.controls.update();
    });
    await page.waitForFunction(() => document.querySelector(".badge-video").inert);
    assert(await page.locator(".badge-video").getAttribute("aria-hidden") === "true", "Backside player was accessible");
    await page.getByRole("button", { name: "Reset the camera view" }).click();
    await page.waitForFunction(() => !document.querySelector(".badge-video").inert);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: true, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    assert(await page.evaluate(() => window.__videoTest.pauses) > 0, "Hidden tab did not pause video");
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      window.__videoTest.players.at(-1).events.onError({ data: 153 });
    });
    await page.getByRole("alert").waitFor();
    assert((await page.getByRole("alert").textContent()).includes("referrer"), "Explicit referrer error missing");
    await page.getByRole("button", { name: "Retry video" }).click();
    await page.waitForSelector(".badge-video iframe");
    await page.waitForFunction(previous => window.__videoTest.players.length > previous, players);
    await page.getByRole("button", { name: "Return to DOOM" }).focus();
    await page.keyboard.press("Space");
    await page.waitForSelector(".badge-video", { state: "detached" });
    await page.waitForFunction(previous => window.__videoTest.ticks > previous, pausedTicks);
    assert(engineCount === await page.evaluate(() => window.__videoTest.engines), "Returning recreated DOOM");
    assert(await page.evaluate(() => window.__videoTest.destroyed) === 2, "Player leaked on error/return");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Play Never Gonna Give You Up on badge" }).click();
    await page.waitForSelector(".badge-video iframe");
    const mobile = await page.evaluate(() => {
      const stage = document.querySelector(".stage").getBoundingClientRect();
      const controls = document.querySelector(".controls").getBoundingClientRect();
      return { stage: stage.toJSON(), controls: controls.toJSON() };
    });
    assert(mobile.controls.left >= mobile.stage.left && mobile.controls.right <= mobile.stage.right,
      "Mobile video controls overflowed the viewer");
    await page.getByRole("button", { name: "Return to DOOM" }).click();
    await page.waitForSelector(".badge-video", { state: "detached" });
    assert(errors.length === 0, `Browser errors: ${errors.join("; ")}`);
  } finally { await context.close(); }

  const liveContext = await parentPage.context().browser().newContext({ reducedMotion: "reduce" });
  const livePage = await liveContext.newPage(), requestsFailed = [], liveErrors = [];
  livePage.on("requestfailed", request => {
    if (request.url().includes("youtube")) requestsFailed.push({ url: request.url(), error: request.failure()?.errorText });
  });
  livePage.on("pageerror", error => liveErrors.push(String(error)));
  let live;
  try {
    await livePage.goto("http://127.0.0.1:5173/");
    await livePage.waitForFunction(() =>
      document.querySelector(".loading-overlay")?.getAttribute("aria-hidden") === "true");
    await livePage.getByRole("button", { name: "Play Never Gonna Give You Up on badge" }).click();
    await livePage.waitForFunction(() => {
      const status = document.querySelector(".controls__hint")?.textContent;
      return status && status !== "Loading YouTube on the badge…" &&
        status !== "YOUTUBE ON BADGE · USE PLAYER CONTROLS";
    }, null, { timeout: 25000 });
    const initialStatus = await livePage.locator(".controls__hint").textContent();
    if (initialStatus.includes("press Play")) {
      const play = livePage.frameLocator(".badge-video iframe").getByRole("button", { name: /^Play/ }).first();
      try {
        await play.click({ timeout: 5000 });
        await livePage.waitForFunction(() =>
          document.querySelector(".controls__hint")?.textContent.includes("Playing Never"), null, { timeout: 10000 });
      } catch {}
    }
    const status = await livePage.locator(".controls__hint").textContent();
    live = { playbackVerified: status.includes("Playing Never"), status, requestsFailed, errors: liveErrors };
    await livePage.screenshot({ path: ".playwright-mcp/video-live-youtube.png" });
    await livePage.getByRole("button", { name: "Return to DOOM" }).click();
    await livePage.waitForSelector(".badge-video", { state: "detached" });
    assert(liveErrors.length === 0, `Live player caused page errors: ${liveErrors.join("; ")}`);
  } finally { await liveContext.close(); }
  return { fixtures: { keyboardToggle: true, reducedMotionNoAutoplay: true, audioPaused: true,
    doomStatePreserved: true, editionPreservesPlayer: true, backsideOcclusion: true,
    hiddenTabPause: true, explicitErrorAndRetry: true, playerCleanup: true, mobileControls: true, errors }, live };
}
