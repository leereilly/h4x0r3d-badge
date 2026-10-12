// Run with Playwright's browser_run_code tool against the production preview on 4173.
async (parentPage) => {
  const context = await parentPage.context().browser().newContext({
    viewport: { width: 1440, height: 1080 }, reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const errors = [];
  const evidence = [];
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  const tab = async key => {
    await page.keyboard.press(key);
    // Chromium may pass through browser chrome (body is active) at the wrap boundary.
    if (await page.evaluate(() => document.activeElement === document.body)) {
      await page.keyboard.press(key);
    }
  };
  page.on("pageerror", error => errors.push(String(error)));
  await page.addInitScript(() => {
    window.__aboutTest = { downs: [], ups: [] };
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = async function (...args) {
      const result = await instantiate.apply(this, args);
      const engine = result.instance?.exports;
      if (!engine?.wasmdoom_tick) return result;
      const exports = { ...engine };
      for (const [name, log] of [["wasmdoom_keydown", "downs"], ["wasmdoom_keyup", "ups"]]) {
        exports[name] = key => {
          window.__aboutTest[log].push(key);
          return engine[name](key);
        };
      }
      window.__aboutTest.ready = true;
      return { module: result.module, instance: { exports } };
    };
  });
  try {
    await page.goto("http://127.0.0.1:4173/");
    await page.waitForFunction(() => window.__aboutTest.ready);
    const about = page.getByRole("button", { name: "About", exact: true });
    const dialog = page.locator("#about-dialog");
    const close = dialog.getByRole("button", { name: "Close", exact: true });
    const canvas = page.locator("canvas");
    await canvas.click();
    await page.keyboard.down("w");
    await about.click();
    assert(await close.evaluate(el => el === document.activeElement), "Close did not receive initial focus");
    assert(await page.evaluate(() => window.__aboutTest.downs.length > 0 && window.__aboutTest.ups.length > 0),
      "Opening About did not release the game's held key");
    await page.keyboard.up("w");
    const downCount = await page.evaluate(() => window.__aboutTest.downs.length);
    await dialog.getByRole("link", { name: "View original post on X" }).focus();
    for (const key of ["w", "ArrowUp", "Space", "Control"]) await page.keyboard.press(key);
    assert(await page.evaluate(count => window.__aboutTest.downs.length === count, downCount),
      "Dialog keyboard input reached DOOM");
    await canvas.evaluate(el => el.focus());
    assert(await dialog.evaluate(el => el.contains(document.activeElement)), "Modal allowed background canvas focus");
    await close.focus();
    await tab("Shift+Tab");
    assert(await dialog.getByRole("link", { name: "Learn more about the badge" })
      .evaluate(el => el === document.activeElement), "Reverse Tab did not wrap within dialog");
    await tab("Tab");
    assert(await close.evaluate(el => el === document.activeElement), "Tab did not wrap to Close");
    await page.keyboard.press("Escape");
    assert(!(await dialog.evaluate(el => el.open)), "Escape did not close dialog");
    assert(await about.evaluate(el => el === document.activeElement), "Escape did not restore About focus");
    for (const [width, height, theme] of [[1440, 1080, "light"], [390, 844, "dark"], [320, 720, "light"]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(theme => {
        document.documentElement.dataset.theme = theme;
      }, theme);
      assert(await about.isVisible(), `About hidden at ${width}px`);
      await about.click();
      await dialog.locator("img").evaluate(img => img.decode());
      const result = await dialog.evaluate(el => {
        const img = el.querySelector("img");
        const rect = el.getBoundingClientRect();
        const wordmark = document.querySelector(".wordmark").getBoundingClientRect();
        const navLinks = document.querySelector(".nav__links").getBoundingClientRect();
        return {
          screenshotLoaded: img.naturalWidth === 568 && img.naturalHeight === 615,
          noHorizontalOverflow: el.scrollWidth === el.clientWidth && document.documentElement.scrollWidth === innerWidth,
          fitsViewport: rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight,
          headerFits: wordmark.right < navLinks.left && navLinks.right <= innerWidth,
          background: getComputedStyle(el).backgroundColor,
          links: [...el.querySelectorAll("a")].map(a => a.href),
        };
      });
      assert(result.screenshotLoaded && result.noHorizontalOverflow && result.fitsViewport && result.headerFits,
        `Responsive dialog failed: ${JSON.stringify(result)}`);
      assert(result.links.includes("https://x.com/martinwoodward/status/1983906491292590455")
        && result.links.includes("https://badger.github.io/"), "Dialog attribution or badge link missing");
      await page.screenshot({ path: `.playwright-mcp/about-${width}-${theme}.png` });
      await close.focus();
      await tab("Shift+Tab");
      assert(await dialog.getByRole("link", { name: "Learn more about the badge" })
        .evaluate(el => el === document.activeElement), `Focus escaped dialog at ${width}px`);
      await page.keyboard.press("Escape");
      assert(!(await dialog.evaluate(el => el.open))
        && await about.evaluate(el => el === document.activeElement), `Escape focus failed at ${width}px`);
      await about.click();
      await dialog.getByRole("link", { name: "Learn more about the badge" }).focus();
      await close.click();
      assert(await about.evaluate(el => el === document.activeElement), "Close did not restore About focus");
      evidence.push({ width, height, theme, ...result });
    }
    assert(await page.locator(".specs").getByRole("link", { name: "Learn more about the badge" })
      .getAttribute("href") === "https://badger.github.io/", "Specifications badge link missing");
    assert(errors.length === 0, `Browser errors: ${errors.join("; ")}`);
    return { focusTrap: true, closeAndEscapeRestoreFocus: true, heldGameKeyReleased: true,
      dialogInputNeverReachedDoom: true, errors, evidence };
  } finally {
    await context.close();
  }
}
