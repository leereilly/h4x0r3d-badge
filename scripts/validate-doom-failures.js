// Browser deployment, failure/retry, StrictMode and resource-disposal checks.
// Start preview :4173, Vite dev :5183, and a static /badge/ deployment :4174.
async (parentPage) => {
  const context = await parentPage.context().browser().newContext({ reducedMotion: "reduce" });
  await context.addInitScript(() => {
    window.__failureTest = { text: [], engines: [], ticks: [], contexts: [], aborts: 0, ready: 0 };
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      window.__failureTest.text.push(text);
      return fillText.call(this, text, ...args);
    };
    const fetchOriginal = fetch;
    window.fetch = (...args) => fetchOriginal(...args).catch(error => {
      if (error.name === "AbortError") window.__failureTest.aborts++;
      throw error;
    });
    const instantiate = WebAssembly.instantiate;
    WebAssembly.instantiate = async function (...args) {
      const result = await instantiate.apply(this, args), e = result.instance?.exports;
      if (!e?.wasmdoom_tick) return result;
      const test = window.__failureTest, index = test.engines.length;
      test.engines.push(e); test.ticks.push(0);
      return { module: result.module, instance: { exports: {
        ...e, wasmdoom_tick: () => { test.ticks[index]++; return e.wasmdoom_tick(); },
      } } };
    };
    const Native = AudioContext;
    window.AudioContext = class extends Native {
      constructor(...args) { super(...args); window.__failureTest.contexts.push(this); }
    };
    const Worklet = AudioWorkletNode;
    window.AudioWorkletNode = class extends Worklet {
      constructor(...args) {
        super(...args);
        this.port.addEventListener("message", ({ data }) => { if (data.ready) window.__failureTest.ready++; });
        this.port.start();
      }
    };
  });
  const results = {};
  let stage = "starting";
  const assert = (condition, message) => { if (!condition) throw new Error(message); };
  try {
    for (const [name, resource, body, message] of [
      ["missingWad", "DOOM1.WAD", null, "HTTP 404"],
      ["corruptWad", "DOOM1.WAD", "IWADbroken", "Invalid original DOOM1.WAD"],
      ["corruptEngine", "wasmdoom.wasm", "not wasm", "CompileError"],
    ]) {
      stage = name;
      const page = await context.newPage(), uncaught = [];
      page.on("pageerror", error => uncaught.push(String(error)));
      const route = `**/doom/${resource}`;
      await page.route(route, request => request.fulfill({
        status: body === null ? 404 : 200, body: body ?? "Not found", contentType: "application/octet-stream",
      }));
      await page.goto("http://127.0.0.1:4173/");
      await page.waitForFunction(expected => window.__failureTest.text.join(" ").includes(expected), message);
      await page.screenshot({ path: `.playwright-mcp/doom-${name}.png` });
      await page.unroute(route);
      await page.locator("canvas").click();
      await page.waitForFunction(() => window.__failureTest.ticks.some(ticks => ticks > 2));
      assert(uncaught.length === 0, `${name} produced an unhandled exception`);
      results[name] = { physicalError: true, clickRetryLoadedRealEngine: true, unhandled: uncaught };
      await page.close();
    }
    {
      stage = "audio failure / retry";
      const page = await context.newPage(), uncaught = [];
      page.on("pageerror", error => uncaught.push(String(error)));
      await page.route("**/doom/wasmdoom.music.wasm", request => request.fulfill({ status: 404, body: "Not found" }));
      await page.goto("http://127.0.0.1:4173/");
      await page.waitForFunction(() => window.__failureTest.ticks[0] > 2);
      await page.locator("canvas").click();
      stage = "audio visible error";
      await page.waitForFunction(() => document.querySelector(".controls__hint").textContent.includes("Audio unavailable"));
      await page.unroute("**/doom/wasmdoom.music.wasm");
      await page.locator("canvas").click();
      stage = "audio retry ready";
      await page.waitForFunction(() => window.__failureTest.ready > 0);
      assert(await page.evaluate(() => !document.querySelector(".controls__hint").textContent.includes("unavailable")),
        "Successful audio retry did not clear error status");
      assert(uncaught.length === 0, "Audio error produced unhandled rejection");
      results.audioFailure = { visibleStatus: true, retryReady: true, unhandled: uncaught };
      await page.close();
    }
    {
      stage = "subdirectory deployment";
      const page = await context.newPage(), requests = [], uncaught = [];
      page.on("request", request => requests.push(request.url()));
      page.on("pageerror", error => uncaught.push(String(error)));
      await page.goto("http://127.0.0.1:4174/badge/");
      await page.waitForFunction(() => window.__failureTest.ticks[0] > 2);
      await page.locator("canvas").click();
      await page.waitForFunction(() => window.__failureTest.ready > 0);
      assert(requests.every(url => url.startsWith("http://127.0.0.1:4174/badge/") ||
        url.startsWith("blob:http://127.0.0.1:4174/")),
        `Subdirectory asset escaped deployment base: ${JSON.stringify(requests)}`);
      assert(uncaught.length === 0, "Subdirectory deployment produced unhandled error");
      results.subdirectory = { realEngineAndMusicLoaded: true, requests, unhandled: uncaught };
      await page.close();
    }
    {
      stage = "StrictMode / disposal";
      const page = await context.newPage(), uncaught = [];
      page.on("pageerror", error => uncaught.push(String(error)));
      await page.goto("http://127.0.0.1:5183/");
      await page.waitForFunction(() => window.__failureTest.ticks[0] > 3);
      await page.waitForTimeout(500);
      assert(await page.evaluate(() => window.__failureTest.engines.length) === 1, "StrictMode left duplicate engines");
      const initialAborts = await page.evaluate(() => window.__failureTest.aborts);
      const disposal = await page.evaluate(async () => {
        const { DoomScreen } = await import("/src/three/DoomScreen.ts");
        const canvas = document.createElement("canvas");
        const listeners = new Map();
        const add = canvas.addEventListener.bind(canvas), remove = canvas.removeEventListener.bind(canvas);
        canvas.addEventListener = (name, fn, options) => { listeners.set(name, fn); add(name, fn, options); };
        canvas.removeEventListener = (name, fn, options) => { listeners.delete(name); remove(name, fn, options); };
        const screen = new DoomScreen(canvas, () => {});
        let disposed = 0;
        screen.texture.addEventListener("dispose", () => { disposed++; });
        const test = window.__failureTest;
        while (test.engines.length < 2 || test.ticks[1] < 2) await new Promise(resolve => setTimeout(resolve, 20));
        canvas.dispatchEvent(new Event("pointerdown"));
        while (test.ready < 1) await new Promise(resolve => setTimeout(resolve, 20));
        screen.dispose(); screen.dispose();
        const ticks = test.ticks[1];
        await new Promise(resolve => setTimeout(resolve, 500));
        const result = { disposed, listeners: listeners.size, beforeTicks: ticks, afterTicks: test.ticks[1],
          audioClosed: test.contexts.every(audio => audio.state === "closed") };
        const beforeEngines = test.engines.length;
        const aborted = new DoomScreen(document.createElement("canvas"), () => {});
        aborted.dispose();
        await new Promise(resolve => setTimeout(resolve, 250));
        const abortedBeforeInstantiation = test.engines.length === beforeEngines;
        const ReactModule = await import("/node_modules/.vite/deps/react.js");
        const React = ReactModule.default ?? ReactModule;
        const ClientModule = await import("/node_modules/.vite/deps/react-dom_client.js");
        const { createRoot } = ClientModule.default ?? ClientModule;
        const host = document.createElement("div");
        document.body.append(host);
        let setups = 0, cleanups = 0;
        const abortsBeforeProbe = test.aborts;
        function StrictProbe() {
          React.useEffect(() => {
            setups++;
            const screen = new DoomScreen(document.createElement("canvas"), () => {});
            return () => { cleanups++; screen.dispose(); };
          }, []);
          return null;
        }
        const root = createRoot(host);
        root.render(React.createElement(React.StrictMode, null, React.createElement(StrictProbe)));
        while (test.engines.length < beforeEngines + 1) await new Promise(resolve => setTimeout(resolve, 20));
        root.unmount(); host.remove();
        await new Promise(resolve => setTimeout(resolve, 200));
        return { ...result, abortedBeforeInstantiation,
          strictProbe: { setups, cleanups, abortedRequests: test.aborts - abortsBeforeProbe } };
      });
      assert(disposal.disposed === 1 && disposal.listeners === 0, "Screen disposal leaked texture or listeners");
      assert(disposal.beforeTicks === disposal.afterTicks && disposal.audioClosed, "Disposed game kept engine/audio running");
      assert(disposal.abortedBeforeInstantiation, "Disposed async load still instantiated");
      assert(disposal.strictProbe.setups === 2 && disposal.strictProbe.cleanups === 2 &&
        disposal.strictProbe.abortedRequests > 0, "React StrictMode setup/cleanup did not cancel async resources");
      assert(uncaught.length === 0, "StrictMode/disposal produced unhandled error");
      results.strictModeAndDispose = { initialAborts, ...disposal, unhandled: uncaught };
      await page.close();
    }
    return results;
  } catch (error) {
    throw new Error(`${stage}: ${String(error)}; completed=${JSON.stringify(results)}`);
  } finally {
    await context.close();
  }
}
