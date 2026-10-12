// Run against Vite on 5173; all scene inspection stays in this isolated test context.
async (parentPage) => {
  const context = await parentPage.context().browser().newContext({
    viewport: { width: 1440, height: 1080 }, reducedMotion: "no-preference",
  });
  const page = await context.newPage();
  const errors = [];
  const results = [];
  await context.addInitScript(() => {
    window.__videoVerification = { ticks: [], engines: [], contexts: [], players: [], destroyed: 0 };
    // Deterministic embed lifecycle only; live YouTube availability is checked separately.
    window.YT = { Player: class {
      constructor(iframe, { events }) {
        this.iframe = iframe;
        this.events = events;
        window.__videoVerification.players.push(this);
        queueMicrotask(() => events.onReady());
      }
      pauseVideo() { this.events.onStateChange({ data: 2 }); }
      destroy() { this.iframe.remove(); window.__videoVerification.destroyed++; }
    } };
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = async (...args) => {
      const result = await instantiate(...args), engine = result.instance?.exports;
      if (!engine?.wasmdoom_tick) return result;
      const test = window.__videoVerification, index = test.engines.length;
      test.engines.push(engine); test.ticks.push(0);
      return { module: result.module, instance: { exports: {
        ...engine, wasmdoom_tick: () => { test.ticks[index]++; return engine.wasmdoom_tick(); },
      } } };
    };
    const Audio = AudioContext;
    window.AudioContext = class extends Audio {
      constructor(...args) { super(...args); window.__videoVerification.contexts.push(this); }
    };
  });
  await context.route("https://www.youtube-nocookie.com/embed/**", route =>
    route.fulfill({ contentType: "text/html", body: "<html style='background:black'><title>YouTube test fixture</title></html>" }));
  page.on("pageerror", error => errors.push(String(error)));
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  try {
    await page.goto("http://127.0.0.1:5173/");
    await page.waitForFunction(() =>
      document.querySelector(".loading-overlay")?.getAttribute("aria-hidden") === "true");
    await page.waitForSelector("canvas");
    await page.waitForTimeout(1000);
    await page.waitForFunction(async () => {
      const resource = performance.getEntriesByType("resource")
        .find(resource => resource.name.includes("/@react-three_fiber.js"));
      return resource && (await import(resource.name))._roots.size > 0;
    });
    await page.evaluate(async () => {
      const resources = performance.getEntriesByType("resource");
      const fiber = await import(resources.find(resource => resource.name.includes("/@react-three_fiber.js")).name);
      const THREE = await import(resources.find(resource => resource.name.includes("/three.js")).name);
      const state = [...fiber._roots.values()][0].store.getState();
      window.__buttonsVerification = { state, THREE };
      state.gl.domElement.focus();
    });
    await page.waitForTimeout(1800);
    for (const edition of ["2026", "2025"]) {
      await page.getByRole("combobox", { name: "Badge edition" }).selectOption(edition);
      await page.waitForFunction(() =>
        document.querySelector(".loading-overlay")?.getAttribute("aria-hidden") === "true");
      await page.evaluate(() => window.__buttonsVerification.state.gl.domElement.focus());
      await page.waitForTimeout(500);
      const buttons = await page.evaluate(() => {
        const { state, THREE } = window.__buttonsVerification;
        const buttons = [];
        state.scene.updateMatrixWorld(true);
        state.scene.traverse(mesh => {
          if (!mesh.name.startsWith("Black_tactile_control_") && !mesh.name.startsWith("BUTTON_")) return;
          mesh.geometry.computeBoundingBox();
          const center = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
          center.z = mesh.geometry.boundingBox.max.z;
          const projected = mesh.localToWorld(center).project(state.camera);
          const rect = state.gl.domElement.getBoundingClientRect();
          buttons.push({
            name: mesh.name, z: mesh.position.z, scale: mesh.scale.x,
            x: rect.x + (projected.x + 1) * rect.width / 2,
            y: rect.y + (1 - projected.y) * rect.height / 2,
          });
        });
        return buttons;
      });
      assert(buttons.length === 5, `${edition}: expected five actual button caps`);
      const cameraBefore = await page.evaluate(() =>
        window.__buttonsVerification.state.camera.position.toArray());
      for (const button of buttons) {
        const first = button.name.endsWith("_up") || button.name.endsWith("_UP");
        const second = button.name.endsWith("_down") || button.name.endsWith("_DOWN");
        await page.mouse.move(button.x, button.y);
        assert(await page.locator("canvas").evaluate(canvas => canvas.style.cursor) === "pointer",
          `${button.name}: missing hover affordance`);
        if (first) await page.screenshot({ path: `.playwright-mcp/button-${edition}-released.png` });
        await page.mouse.down();
        await page.waitForTimeout(240);
        const pressed = await page.evaluate(name => {
          const mesh = window.__buttonsVerification.state.scene.getObjectByName(name);
          return { z: mesh.position.z, scale: mesh.scale.x };
        }, button.name);
        assert(pressed.z < button.z && pressed.scale < button.scale, `${button.name}: cap did not depress`);
        assert(page.url().startsWith("http://127.0.0.1:5173"), "Navigated before release");
        if (first) await page.screenshot({ path: `.playwright-mcp/button-${edition}-pressed.png` });
        // Releasing away must spring back without activating the top-right link.
        if (first) await page.mouse.move(button.x - 60, button.y);
        await page.mouse.up();
        await page.waitForTimeout(450);
        const released = await page.evaluate(name => {
          const mesh = window.__buttonsVerification.state.scene.getObjectByName(name);
          return { z: mesh.position.z, scale: mesh.scale.x };
        }, button.name);
        assert(released.z === button.z && released.scale === button.scale,
          `${button.name}: did not return to its exact resting transform`);
        assert(page.url().startsWith("http://127.0.0.1:5173"), "Wrong button / canceled press navigated");
        if (second) {
          const iframe = page.locator(".badge-video iframe");
          await iframe.waitFor({ state: "attached" });
          assert(await iframe.isVisible(), `${edition}: transparent housing incorrectly occluded the player`);
          assert((await iframe.getAttribute("src")).startsWith(
            "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?"), "Wrong video embed");
          assert(await iframe.getAttribute("referrerpolicy") === "strict-origin-when-cross-origin",
            "YouTube requires a browser referrer");
          const tick = await page.evaluate(() => window.__videoVerification.ticks.at(-1));
          await page.waitForTimeout(300);
          assert(tick === await page.evaluate(() => window.__videoVerification.ticks.at(-1)),
            "DOOM kept ticking behind the video");
          assert(await page.evaluate(() => window.__videoVerification.contexts.every(c => c.state !== "running")),
            "DOOM audio kept running behind the video");
          const bounds = await iframe.boundingBox();
          const expected = await page.evaluate(async edition => {
            const { BADGE_EDITIONS, computeScreenPlacement } = await import("/src/constants/badge.ts");
            const { state, THREE } = window.__buttonsVerification;
            const badge = BADGE_EDITIONS[edition];
            const placement = computeScreenPlacement(badge.opening, badge.center, badge.inset, badge.forwardOffset);
            let plane;
            state.scene.traverse(object => {
              if (object.geometry?.type === "PlaneGeometry" &&
                object.geometry.parameters.width === placement.width) plane = object;
            });
            const rect = state.gl.domElement.getBoundingClientRect();
            const points = [-1, 1].flatMap(x => [-1, 1].map(y => {
              const point = new THREE.Vector3(
                x * placement.width / 2, y * placement.height / 2, 0,
              );
              plane.localToWorld(point).project(state.camera);
              return { x: rect.x + (point.x + 1) * rect.width / 2,
                y: rect.y + (1 - point.y) * rect.height / 2 };
            }));
            return { x: Math.min(...points.map(p => p.x)), y: Math.min(...points.map(p => p.y)),
              width: Math.max(...points.map(p => p.x)) - Math.min(...points.map(p => p.x)),
              height: Math.max(...points.map(p => p.y)) - Math.min(...points.map(p => p.y)) };
          }, edition);
          assert(bounds && ["x", "y", "width", "height"].every(key => Math.abs(bounds[key] - expected[key]) < 3),
            `${edition}: iframe is not aligned to the actual screen: ${JSON.stringify({ bounds, expected })}`);
          await page.screenshot({ path: `.playwright-mcp/video-${edition}-screen.png` });
          const engines = await page.evaluate(() => window.__videoVerification.engines.length);
          await page.mouse.move(button.x, button.y);
          await page.mouse.down();
          await page.waitForTimeout(100);
          await page.mouse.up();
          await page.waitForSelector(".badge-video", { state: "detached" });
          await page.waitForFunction(previous => window.__videoVerification.ticks.at(-1) > previous, tick);
          assert(engines === await page.evaluate(() => window.__videoVerification.engines.length),
            "Returning to DOOM recreated its engine");
          await page.evaluate(() => window.__buttonsVerification.state.gl.domElement.focus());
        }
      };
      const cameraAfter = await page.evaluate(() =>
        window.__buttonsVerification.state.camera.position.toArray());
      assert(JSON.stringify(cameraBefore) === JSON.stringify(cameraAfter), "Button presses rotated the camera");
      const first = buttons.find(button => button.name.endsWith("_up") || button.name.endsWith("_UP"));
      await page.mouse.move(first.x, first.y);
      await page.mouse.down();
      await page.waitForTimeout(150);
      await page.locator("canvas").dispatchEvent("pointercancel", { pointerId: 1 });
      await page.mouse.up();
      await page.waitForTimeout(450);
      assert(page.url().startsWith("http://127.0.0.1:5173"), "Canceled pointer navigated");
      results.push({ edition, buttons: buttons.length, heldAnimation: true, release: true, cancel: true,
        embeddedVideoAlignment: true, doomPausedAndPreserved: true, returnButton: true });
    }

    const canvas = await page.locator("canvas").boundingBox();
    const cameraBeforeDrag = await page.evaluate(() =>
      window.__buttonsVerification.state.camera.position.toArray());
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await page.mouse.down();
    await page.mouse.move(canvas.x + canvas.width / 2 + 80, canvas.y + canvas.height / 2, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const cameraAfterDrag = await page.evaluate(() =>
      window.__buttonsVerification.state.camera.position.toArray());
    assert(JSON.stringify(cameraBeforeDrag) !== JSON.stringify(cameraAfterDrag), "Ordinary badge drag stopped working");
    await page.locator("canvas").dblclick();
    await page.waitForTimeout(1200);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("combobox", { name: "Badge edition" }).selectOption("2026");
    await page.waitForFunction(() =>
      document.querySelector(".loading-overlay")?.getAttribute("aria-hidden") === "true");
    await page.waitForTimeout(200);
    const first = await page.evaluate(() => {
      const { state, THREE } = window.__buttonsVerification;
      const mesh = state.scene.getObjectByName("Black_tactile_control_up");
      state.scene.updateMatrixWorld(true);
      const center = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
      center.z = mesh.geometry.boundingBox.max.z;
      const p = mesh.localToWorld(center).project(state.camera);
      const r = state.gl.domElement.getBoundingClientRect();
      return { x: r.x + (p.x + 1) * r.width / 2, y: r.y + (1 - p.y) * r.height / 2 };
    });
    await page.route("https://githubuniverse.com/**", route =>
      route.fulfill({ contentType: "text/html", body: "<title>Universe navigation verified</title>" }));
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    await page.waitForTimeout(100);
    assert(page.url().startsWith("http://127.0.0.1:5173"), "Reduced-motion press navigated before release");
    await page.mouse.up();
    await page.waitForURL("https://githubuniverse.com/");
    await page.goBack();
    await page.waitForSelector("canvas");
    await page.waitForTimeout(1000);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.waitForTimeout(1800);
    const animatedFirst = await page.evaluate(async () => {
      const resources = performance.getEntriesByType("resource");
      const fiber = await import(resources.find(resource => resource.name.includes("/@react-three_fiber.js")).name);
      const THREE = await import(resources.find(resource => resource.name.includes("/three.js")).name);
      const state = [...fiber._roots.values()][0].store.getState();
      const mesh = state.scene.getObjectByName("Black_tactile_control_up");
      state.scene.updateMatrixWorld(true);
      mesh.geometry.computeBoundingBox();
      const center = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
      center.z = mesh.geometry.boundingBox.max.z;
      const p = mesh.localToWorld(center).project(state.camera);
      const r = state.gl.domElement.getBoundingClientRect();
      return { x: r.x + (p.x + 1) * r.width / 2, y: r.y + (1 - p.y) * r.height / 2 };
    });
    await page.mouse.move(animatedFirst.x, animatedFirst.y);
    await page.mouse.down();
    await page.waitForTimeout(200);
    assert(page.url().startsWith("http://127.0.0.1:5173"), "Animated press navigated before release");
    await page.mouse.up();
    assert(page.url().startsWith("http://127.0.0.1:5173"), "Navigation skipped the release animation");
    await page.waitForURL("https://githubuniverse.com/");
    assert(errors.length === 0, `Browser errors: ${errors.join("; ")}`);
    return { results, simulatedYouTubeAPI: true, ordinaryDrag: true, reducedMotionReleaseNavigation: true,
      animatedReleaseNavigation: page.url(), errors };
  } catch (error) {
    throw new Error(`${error}\nBrowser errors: ${errors.join("; ")}`);
  } finally {
    await context.close();
  }
}
