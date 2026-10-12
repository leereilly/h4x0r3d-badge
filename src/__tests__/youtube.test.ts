import { afterEach, describe, expect, it, vi } from "vitest";
import { YouTubePlayback, youtubeEmbedURL } from "../three/youtube";

const disposables: YouTubePlayback[] = [];
afterEach(() => {
  disposables.splice(0).forEach(player => player.dispose());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(autoplay = true) {
  vi.useFakeTimers();
  const documentEvents = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", documentEvents);
  const pauseVideo = vi.fn(), destroy = vi.fn();
  let events: {
    onReady: () => void;
    onStateChange: (event: { data: number }) => void;
    onError: (event: { data: number }) => void;
    onAutoplayBlocked: () => void;
  };
  vi.stubGlobal("window", { YT: {
    Player: class {
      constructor(_iframe: HTMLIFrameElement, options: { events: typeof events }) { events = options.events; }
      pauseVideo = pauseVideo;
      destroy = destroy;
    },
  } });
  const status = vi.fn(), error = vi.fn();
  const iframe = { src: youtubeEmbedURL("http://localhost:5173", autoplay), remove: vi.fn() };
  const player = new YouTubePlayback(iframe as unknown as HTMLIFrameElement, autoplay, status, error);
  disposables.push(player);
  return { player, iframe, documentEvents, pauseVideo, destroy, status, error, events: () => events };
}

describe("YouTube badge playback", () => {
  it("uses the official embed, passes deployment origin, and disables autoplay for reduced motion", () => {
    const url = new URL(youtubeEmbedURL("https://example.com", false));
    expect(url.origin).toBe("https://www.youtube-nocookie.com");
    expect(url.pathname).toBe("/embed/dQw4w9WgXcQ");
    expect(url.searchParams.get("origin")).toBe("https://example.com");
    expect(url.searchParams.get("enablejsapi")).toBe("1");
    expect(url.searchParams.get("autoplay")).toBe("0");
    expect(new URL(youtubeEmbedURL("http://localhost:5173", true)).searchParams.get("autoplay")).toBe("1");
  });

  it("reports blocked autoplay and paused/playing state without claiming success at load", async () => {
    const test = setup();
    await Promise.resolve();
    test.events().onReady();
    expect(test.status.mock.lastCall?.[0]).toContain("if autoplay is blocked");
    test.events().onAutoplayBlocked();
    expect(test.status.mock.lastCall?.[0]).toContain("Autoplay blocked");
    test.events().onStateChange({ data: 1 });
    expect(test.status.mock.lastCall?.[0]).toContain("Playing");
    test.events().onStateChange({ data: 2 });
    expect(test.status.mock.lastCall?.[0]).toContain("paused");
    vi.advanceTimersByTime(20000);
    expect(test.error).not.toHaveBeenCalled();
  });

  it("keeps reduced-motion playback explicitly user initiated", async () => {
    const test = setup(false);
    await Promise.resolve();
    test.events().onReady();
    expect(test.status.mock.lastCall?.[0]).toContain("Autoplay is off: press Play");
  });

  it.each([101, 150, 153, 100])("shows an explicit player error %s and releases the player", async code => {
    const test = setup();
    await Promise.resolve();
    test.events().onError({ data: code });
    expect(test.error).toHaveBeenCalledOnce();
    expect(test.destroy).toHaveBeenCalledOnce();
    const count = test.status.mock.calls.length;
    test.events().onReady();
    test.events().onStateChange({ data: 1 });
    test.events().onAutoplayBlocked();
    vi.advanceTimersByTime(20000);
    expect(test.status).toHaveBeenCalledTimes(count);
  });

  it("times out a blocked iframe, permitting an explicit retry instead of a blank screen", async () => {
    const test = setup();
    await Promise.resolve();
    vi.advanceTimersByTime(18000);
    expect(test.error.mock.lastCall?.[0]).toContain("did not become ready");
    expect(test.destroy).toHaveBeenCalledOnce();
  });

  it("pauses on hidden tabs and destroys once on return/unmount, ignoring late events", async () => {
    const test = setup();
    await Promise.resolve();
    test.documentEvents.hidden = true;
    test.documentEvents.dispatchEvent(new Event("visibilitychange"));
    expect(test.pauseVideo).toHaveBeenCalledOnce();
    test.player.dispose();
    test.player.dispose();
    test.documentEvents.dispatchEvent(new Event("visibilitychange"));
    test.events().onError({ data: 100 });
    test.events().onReady();
    vi.advanceTimersByTime(20000);
    expect(test.pauseVideo).toHaveBeenCalledOnce();
    expect(test.destroy).toHaveBeenCalledOnce();
    expect(test.error).not.toHaveBeenCalled();
  });

  it("does not create a late player after unmount during API loading", async () => {
    const test = setup();
    test.player.dispose();
    await Promise.resolve();
    vi.advanceTimersByTime(20000);
    expect(test.destroy).not.toHaveBeenCalled();
    expect(test.iframe.remove).toHaveBeenCalledOnce();
    expect(test.error).not.toHaveBeenCalled();
  });

  it("disables autoplay when a tab hides before the player API connects", async () => {
    const test = setup();
    test.documentEvents.hidden = true;
    test.documentEvents.dispatchEvent(new Event("visibilitychange"));
    expect(new URL(test.iframe.src).searchParams.get("autoplay")).toBe("0");
    await Promise.resolve();
    test.events().onReady();
    expect(test.pauseVideo).toHaveBeenCalledOnce();
  });

  it("removes even an unconnected autoplay frame if the official API is blocked", async () => {
    vi.useFakeTimers();
    const script = { remove: vi.fn(), onerror: null };
    vi.stubGlobal("document", Object.assign(new EventTarget(), {
      hidden: false, createElement: () => script, head: { appendChild: vi.fn() },
    }));
    vi.stubGlobal("window", {});
    const iframe = { src: youtubeEmbedURL("http://localhost:5173", true), remove: vi.fn() };
    const error = vi.fn();
    disposables.push(new YouTubePlayback(iframe as unknown as HTMLIFrameElement, true, vi.fn(), error));
    await vi.advanceTimersByTimeAsync(12000);
    expect(error.mock.lastCall?.[0]).toContain("could not load");
    expect(iframe.remove).toHaveBeenCalledOnce();
    expect(script.remove).toHaveBeenCalledOnce();
  });
});
