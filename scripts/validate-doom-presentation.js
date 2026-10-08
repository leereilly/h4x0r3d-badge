// Check normal-motion smoothing and that camera frames do not re-upload unchanged DOOM pixels.
async (parentPage) => {
  const context = await parentPage.context().browser().newContext({
    viewport: { width: 1440, height: 1080 }, reducedMotion: "no-preference",
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__presentation = { metadata: new WeakMap(), uploads: 0, matrices: [] };
    for (const Prototype of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      for (const name of ["texImage2D", "texStorage2D", "texSubImage2D"]) {
        const original = Prototype[name];
        if (!original) continue;
        Prototype[name] = function (...args) {
          const t = window.__presentation;
          const texture = this.getParameter(this.TEXTURE_BINDING_2D);
          if (name !== "texSubImage2D" && typeof args[3] === "number" && typeof args[4] === "number") {
            if (texture) t.metadata.set(texture, [args[3], args[4]]);
          }
          const size = t.metadata.get(texture);
          if ((name === "texImage2D" || name === "texSubImage2D") && size?.[0] === 320 && size[1] === 200) t.uploads++;
          return original.apply(this, args);
        };
      }
      const draw = Prototype.drawElements;
      Prototype.drawElements = function (...args) {
        const t = window.__presentation, program = this.getParameter(this.CURRENT_PROGRAM);
        if (program && !this.getParameter(this.FRAMEBUFFER_BINDING)) {
          const location = this.getUniformLocation(program, "map");
          if (location) {
            const unit = this.getUniform(program, location), active = this.getParameter(this.ACTIVE_TEXTURE);
            this.activeTexture(this.TEXTURE0 + unit);
            const size = t.metadata.get(this.getParameter(this.TEXTURE_BINDING_2D));
            this.activeTexture(active);
            if (size?.[0] === 320 && size[1] === 200) {
              const matrix = this.getUniform(program, this.getUniformLocation(program, "modelViewMatrix"));
              t.matrix = Array.from(matrix);
              t.matrices.push(t.matrix);
            }
          }
        }
        return draw.apply(this, args);
      };
    }
  });
  const delta = (a, b) => Math.sqrt(a.reduce((sum, v, i) => sum + (v - b[i]) ** 2, 0));
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  try {
    await page.goto("http://127.0.0.1:4173/");
    await page.waitForFunction(() => !!window.__presentation.matrix);
    await page.waitForTimeout(700);
    await page.locator("canvas").click();
    const uploadsBefore = await page.evaluate(() => window.__presentation.uploads);
    await page.waitForTimeout(600);
    const stableUploads = await page.evaluate(() => window.__presentation.uploads) - uploadsBefore;
    assert(stableUploads === 0, `Unchanged title reuploaded ${stableUploads} times`);
    await page.waitForTimeout(300);
    const front = await page.evaluate(() => window.__presentation.matrix);
    const bounds = await page.locator("canvas").boundingBox();
    const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
    await page.mouse.move(x, y); await page.mouse.down();
    await page.mouse.move(x + bounds.height * 0.12, y + 30, { steps: 15 });
    await page.mouse.up(); await page.waitForTimeout(600);
    const rotated = await page.evaluate(() => window.__presentation.matrix);
    assert(delta(front, rotated) > 0.1, "OrbitControls did not rotate scene");
    await page.locator("canvas").dblclick();
    await page.waitForTimeout(45);
    const intermediate = await page.evaluate(() => window.__presentation.matrix);
    assert(delta(front, intermediate) > 0.01 && delta(rotated, intermediate) > 0.01, "Reset snapped instead of easing");
    await page.waitForTimeout(1300);
    const settled = await page.evaluate(() => window.__presentation.matrix);
    assert(delta(front, settled) < 0.01, `Reset did not restore front: error=${delta(front, settled)}`);
    // Focused canvas prevents idle spin; after focus leaves, the existing idle rig resumes.
    await page.locator("button[aria-label='Reset the camera view']").focus();
    await page.waitForTimeout(5500);
    const spun = await page.evaluate(() => window.__presentation.matrix);
    assert(delta(front, spun) > 0.01, "Original idle badge motion no longer resumes");
    await page.locator("canvas").dblclick(); await page.waitForTimeout(1500);
    const rigReset = await page.evaluate(() => window.__presentation.matrix);
    assert(delta(front, rigReset) < 0.01, "Reset did not restore independently spun badge rig");
    await page.screenshot({ path: ".playwright-mcp/doom-normal-motion-reset.png" });
    return { unchangedTitleUploads: stableUploads, smoothIntermediate: delta(front, intermediate),
      settledError: delta(front, settled), idleRigResumed: true, rigResetError: delta(front, rigReset) };
  } finally {
    await context.close();
  }
}
