// Physical-screen visual regression: compare projected pixels to the native framebuffer.
// Test-only WebGL / WASM inspection; no production globals or altered game state.
async (parentPage) => {
  const context = await parentPage.context().browser().newContext({
    viewport: { width: 1440, height: 1080 }, deviceScaleFactor: 2, reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__depth = { metadata: new WeakMap(), capture: false };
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
        for (let a = 2; a <= 8; a++) for (let b = 2; b <= 8; b++) {
          const u = a / 10, v = b / 10;
          const position = multiply(t.projection, multiply(t.modelView, [(u - 0.5) * 43.4666666667, (v - 0.5) * 32.6, 0, 1]));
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
          if (pixel[0] + pixel[1] + pixel[2] < 5) blackArtifacts++;
        }
        t.result = { eligible, blackArtifacts };
        return result;
      };
    }
  });
  try {
    await page.goto("http://127.0.0.1:4173/");
    await page.waitForFunction(() => !!window.__depth.engine);
    await page.locator("canvas").click();
    for (const key of ["Escape", "Enter", "Enter", "Enter"]) {
      await page.keyboard.press(key); await page.waitForTimeout(150);
    }
    await page.waitForTimeout(4000);
    const bounds = await page.locator("canvas").boundingBox();
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    const samples = [];
    for (const [yaw, pitch] of [[0, 0], [-80, 0], [-60, 25], [-30, -35],
      [30, 35], [60, -25], [80, 0], [0, 40], [0, -40]]) {
      await page.locator("canvas").dblclick(); await page.waitForTimeout(250);
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x + bounds.height * yaw / (360 * 0.85),
        y + bounds.height * pitch / (360 * 0.85), { steps: 20 });
      await page.mouse.up(); await page.waitForTimeout(550);
      await page.evaluate(() => {
        window.__depth.modelView = null; window.__depth.projection = null;
        window.__depth.result = null; window.__depth.capture = true;
      });
      await page.waitForTimeout(120);
      const result = await page.evaluate(() => { window.__depth.capture = false; return window.__depth.result; });
      if (!result || result.eligible < 10 || result.blackArtifacts !== 0) {
        throw new Error(`Physical screen depth failure at ${yaw},${pitch}: ${JSON.stringify(result)}`);
      }
      samples.push({ yaw, pitch, ...result });
      await page.screenshot({ path: `.playwright-mcp/doom-depth-fixed-${yaw}-${pitch}.png` });
    }
    return { nativeFramebufferCompared: true, samples };
  } finally {
    await context.close();
  }
}
