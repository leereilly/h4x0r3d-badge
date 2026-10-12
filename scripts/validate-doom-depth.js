// Physical-screen visual regression: compare projected pixels to the native framebuffer.
// Test-only WebGL / WASM inspection; no production globals or altered game state.
async (parentPage) => {
  const context = await parentPage.context().browser().newContext({
    viewport: { width: 1440, height: 1080 }, deviceScaleFactor: 2, reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.addInitScript(() => {
    window.__depth = { metadata: new WeakMap(), capture: false };
    const NativeAudioContext = AudioContext;
    window.AudioContext = class extends NativeAudioContext {
      constructor(...args) {
        super(...args);
        window.__depth.audio = this;
      }
    };
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = async function (...args) {
      const result = await instantiate.apply(this, args);
      if (result.instance?.exports.wasmdoom_tick) window.__depth.engine = result.instance.exports;
      return result;
    };
    for (const Prototype of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      for (const name of ["texImage2D", "texStorage2D"]) {
        const original = Prototype[name];
        if (!original) continue;
        Prototype[name] = function (...args) {
          if (args.length >= 5 && typeof args[3] === "number" && typeof args[4] === "number") {
            const texture = this.getParameter(this.TEXTURE_BINDING_2D);
            if (texture) window.__depth.metadata.set(texture, [args[3], args[4]]);
          }
          return original.apply(this, args);
        };
      }
      const draw = Prototype.drawElements;
      Prototype.drawElements = function (...args) {
        const result = draw.apply(this, args);
        const t = window.__depth;
        if (!t.capture || !t.engine || this.getParameter(this.FRAMEBUFFER_BINDING)) return result;
        const program = this.getParameter(this.CURRENT_PROGRAM);
        const map = this.getUniformLocation(program, "map");
        if (map) {
          const unit = this.getUniform(program, map);
          const active = this.getParameter(this.ACTIVE_TEXTURE);
          this.activeTexture(this.TEXTURE0 + unit);
          const size = t.metadata.get(this.getParameter(this.TEXTURE_BINDING_2D));
          this.activeTexture(active);
          if (size?.[0] === 320 && size[1] === 200) {
            t.modelView = this.getUniform(program, this.getUniformLocation(program, "modelViewMatrix"));
            t.projection = this.getUniform(program, this.getUniformLocation(program, "projectionMatrix"));
          }
        }
        if (!t.modelView || !t.projection) return result;
        const multiply = (m, v) => [0, 1, 2, 3].map(row => m[row] * v[0] + m[row + 4] * v[1] +
          m[row + 8] * v[2] + m[row + 12] * v[3]);
        const e = t.engine, frame = new Uint8Array(e.memory.buffer, e.wasmdoom_get_framebuffer(), 64000);
        const palette = new Uint8Array(e.memory.buffer, e.wasmdoom_get_palette(), 768);
        const pixel = new Uint8Array(4);
        let eligible = 0, blackArtifacts = 0;
        const edges = { left: 0, right: 0 };
        const columns = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8];
        if (t.checkEdges) columns.push(0.03, 0.97);
        for (const u of columns) for (let b = 2; b <= 8; b++) {
          const v = b / 10;
          const edition = document.querySelector("#badge-edition").value;
          const height = edition === "2026" ? 0.0329 : 32.6;
          const width = edition === "2026" ? 0.0487 : 47.1;
          const position = multiply(t.projection, multiply(t.modelView, [(u - 0.5) * width, (v - 0.5) * height, 0, 1]));
          const x = Math.round((position[0] / position[3] + 1) * this.drawingBufferWidth / 2);
          const y = Math.round((position[1] / position[3] + 1) * this.drawingBufferHeight / 2);
          if (x < 0 || y < 0 || x >= this.drawingBufferWidth || y >= this.drawingBufferHeight) continue;
          const tx = Math.floor(u * 320), ty = Math.floor((1 - v) * 200);
          let safe = true;
          for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
            const index = frame[(ty + dy) * 320 + tx + dx] * 3;
            if (palette[index] + palette[index + 1] + palette[index + 2] < 25) safe = false;
          }
          if (!safe) continue;
          this.readPixels(x, y, 1, 1, this.RGBA, this.UNSIGNED_BYTE, pixel);
          eligible++;
          if (u < 0.1) edges.left++;
          if (u > 0.9) edges.right++;
          if (pixel[0] + pixel[1] + pixel[2] < 5) blackArtifacts++;
        }
        t.result = { eligible, blackArtifacts, edges };
        return result;
      };
    }
  });
  try {
    await page.goto("http://127.0.0.1:4173/");
    const selector = page.getByRole("combobox", { name: "Badge edition" });
    if (await selector.inputValue() !== "2026") throw new Error("2026 badge is not the default");
    await page.waitForFunction(() => !!window.__depth.engine);
    await page.locator("canvas").click();
    for (const key of ["Escape", "Enter", "Enter", "Enter"]) {
      await page.keyboard.press(key); await page.waitForTimeout(150);
    }
    await page.waitForTimeout(4000);
    const bounds = await page.locator("canvas").boundingBox();
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    const samples = [];
    await page.evaluate(() => {
      window.__depth.originalEngine = window.__depth.engine;
      window.__depth.originalAudio = window.__depth.audio;
      const e = window.__depth.engine;
      e.wasmdoom_snapshot_player();
      const p = new DataView(e.memory.buffer, e.wasmdoom_player_snapshot_ptr(), 164);
      window.__depth.playerPosition = [p.getInt32(128, true), p.getInt32(132, true)];
    });
    for (const edition of ["2026", "2025", "2026"]) {
      await selector.selectOption(edition);
      await page.waitForFunction(() => document.querySelector(".loading-overlay").getAttribute("aria-hidden") === "true");
      await page.waitForTimeout(500);
      const preserved = await page.evaluate(() => {
        const t = window.__depth, e = t.engine;
        e.wasmdoom_snapshot_player();
        const p = new DataView(e.memory.buffer, e.wasmdoom_player_snapshot_ptr(), 164);
        return e === t.originalEngine && t.audio === t.originalAudio && t.audio.state === "running"
          && p.getInt32(128, true) === t.playerPosition[0]
          && p.getInt32(132, true) === t.playerPosition[1];
      });
      if (!preserved) throw new Error(`Edition ${edition} reset the running game or audio`);
      for (const [yaw, pitch] of [[0, 0], [-80, 0], [-60, 25], [-30, -35],
        [30, 35], [60, -25], [80, 0], [0, 40], [0, -40]]) {
        await page.locator("canvas").dblclick(); await page.waitForTimeout(250);
        await page.mouse.move(x, y); await page.mouse.down();
        await page.mouse.move(x + bounds.height * yaw / (360 * 0.85),
          y + bounds.height * pitch / (360 * 0.85), { steps: 20 });
        await page.mouse.up(); await page.waitForTimeout(550);
        const checkEdges = yaw === 0 && pitch === 0;
        await page.evaluate(checkEdges => {
          window.__depth.modelView = null; window.__depth.projection = null;
          window.__depth.checkEdges = checkEdges;
          window.__depth.result = null; window.__depth.capture = true;
        }, checkEdges);
        await page.waitForTimeout(120);
        const result = await page.evaluate(() => { window.__depth.capture = false; return window.__depth.result; });
        if (!result || result.eligible < 10 || result.blackArtifacts !== 0
          || (checkEdges && (!result.edges.left || !result.edges.right))) {
          throw new Error(`Edition ${edition} physical screen depth failure at ${yaw},${pitch}: ${JSON.stringify(result)}`);
        }
        samples.push({ edition, yaw, pitch, ...result });
        if (yaw === 0 && pitch === 0) {
          await page.screenshot({ path: `.playwright-mcp/doom-${edition}-front.png` });
        }
      }
    }
    if (errors.length) throw new Error(`Browser errors: ${errors.join("; ")}`);
    return { defaultEdition: "2026", gameAndAudioPreservedAcrossEditions: true, nativeFramebufferCompared: true, samples };
  } finally {
    await context.close();
  }
}
