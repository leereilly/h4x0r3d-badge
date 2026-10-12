export interface YouTubePlayer {
  pauseVideo(): void;
  destroy(): void;
}

interface YouTubeAPI {
  Player: new (iframe: HTMLIFrameElement, options: {
    events: {
      onReady: () => void;
      onStateChange: (event: { data: number }) => void;
      onError: (event: { data: number }) => void;
      onAutoplayBlocked: () => void;
    };
  }) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeAPI;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YouTubeAPI> | undefined;

export function youtubeEmbedURL(origin: string, autoplay: boolean): string {
  const url = new URL("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
  url.search = new URLSearchParams({
    enablejsapi: "1", origin, autoplay: autoplay ? "1" : "0",
    playsinline: "1", controls: "1", rel: "0",
  }).toString();
  return url.href;
}

function loadAPI(): Promise<YouTubeAPI> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<YouTubeAPI>((resolve, reject) => {
    const script = document.createElement("script");
    const previous = window.onYouTubeIframeAPIReady;
    const cleanup = () => {
      clearTimeout(timer);
      script.onerror = null;
      if (window.onYouTubeIframeAPIReady === ready) window.onYouTubeIframeAPIReady = previous;
    };
    const fail = () => {
      cleanup();
      script.remove();
      reject(new Error("YouTube player could not load. Check your connection or content blocker."));
    };
    const ready = () => {
      cleanup();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error("YouTube player API unavailable."));
      previous?.();
    };
    const timer = setTimeout(fail, 12000);
    window.onYouTubeIframeAPIReady = ready;
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch(error => {
    apiPromise = undefined;
    throw error;
  });
  return apiPromise;
}

/** Owns one embedded player; never downloads or proxies YouTube media. */
export class YouTubePlayback {
  private player: YouTubePlayer | undefined;
  private disposed = false;
  private timer: ReturnType<typeof setTimeout>;

  constructor(private readonly iframe: HTMLIFrameElement, autoplay: boolean,
    private readonly status: (message: string) => void,
    private readonly error: (message: string) => void,
  ) {
    this.status("Loading YouTube on the badge…");
    this.timer = setTimeout(() => this.fail(
      "YouTube did not become ready. Check your connection, consent settings or content blocker.",
    ), 18000);
    document.addEventListener("visibilitychange", this.visibility);
    void loadAPI().then(api => {
      if (this.disposed) return;
      this.player = new api.Player(iframe, {
        events: {
          onReady: () => {
            if (this.disposed) return;
            clearTimeout(this.timer);
            this.visibility();
            this.status(autoplay
              ? "Use YouTube's Play button if autoplay is blocked."
              : "Autoplay is off: press Play in the badge's YouTube player.");
          },
          onStateChange: ({ data }) => {
            if (this.disposed) return;
            if (data === 1) {
              this.visibility();
              this.status("Playing Never Gonna Give You Up on the badge.");
            } else if (data === 2) this.status("Video paused. Use the badge's player to resume.");
            else if (data === 0) this.status("Video ended. Replay or return to DOOM.");
          },
          onAutoplayBlocked: () => {
            if (!this.disposed) this.status("Autoplay blocked: press Play in the badge's YouTube player.");
          },
          onError: ({ data }) => this.fail(data === 101 || data === 150
            ? `YouTube refused embedded playback (error ${data}). The video may be restricted or unavailable here.`
            : data === 153
              ? "YouTube requires a valid browser referrer for embedded playback."
              : `YouTube playback unavailable (error ${data}). Check access or retry.`),
        },
      });
    }).catch(error => this.fail(String(error)));
  }

  private visibility = () => {
    if (!document.hidden || this.disposed) return;
    if (this.player) this.player.pauseVideo();
    else {
      const url = new URL(this.iframe.src);
      url.searchParams.set("autoplay", "0");
      this.iframe.src = url.href;
    }
  };

  private fail(message: string) {
    if (this.disposed) return;
    this.dispose();
    this.status(message);
    this.error(message);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearTimeout(this.timer);
    document.removeEventListener("visibilitychange", this.visibility);
    this.player?.destroy();
    this.player = undefined;
    // Also stop a frame that loaded but could not connect to the player API.
    this.iframe.remove();
  }
}
