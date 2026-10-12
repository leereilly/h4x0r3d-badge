// SPDX-License-Identifier: GPL-2.0-or-later
import * as THREE from "three";
import { assertWasmdoomExports, type WasmdoomExports } from "../doom/vendor/wasmdoom-exports";
import { stageArgv } from "../doom/vendor/wasmdoom-host";
import { createEventDispatcher, EVENT } from "../doom/vendor/wasmdoom-events";
import { DoomAudio } from "../doom/audio";
import { DoomInput, KEY_MAP } from "../doom/input";
import { DoomClock, expandFrame, TIC_MS } from "../doom/frame";

export class DoomScreen {
  readonly texture: THREE.DataTexture;
  private pixels = new Uint8Array(320 * 200 * 4);
  private engine: WasmdoomExports | null = null;
  private abort = new AbortController();
  private disposed = false;
  private failed = false;
  private loading = false;
  private suspended = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private tickLoop: (() => void) | null = null;
  private clock = new DoomClock();
  private pendingUps = new Set<number>();
  private input = new DoomInput(key => {
    this.pendingUps.delete(key);
    this.engine?.wasmdoom_keydown(key);
  }, key => { this.pendingUps.add(key); });
  private audio: DoomAudio;
  private previousTabIndex: string | null;
  private previousLabel: string | null;

  constructor(private canvas: HTMLCanvasElement, private onAudioStatus: (message: string) => void) {
    this.texture = new THREE.DataTexture(this.pixels, 320, 200, THREE.RGBAFormat);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.flipY = true;
    this.previousTabIndex = canvas.getAttribute("tabindex");
    this.previousLabel = canvas.getAttribute("aria-label");
    canvas.tabIndex = 0;
    canvas.setAttribute("aria-label", "DOOM badge. Click for keyboard and audio; Escape opens menu. Drag rotates badge.");
    this.audio = this.createAudio();
    canvas.addEventListener("pointerdown", this.gesture);
    canvas.addEventListener("keydown", this.keydown);
    canvas.addEventListener("keyup", this.keyup);
    canvas.addEventListener("blur", this.release);
    window.addEventListener("blur", this.release);
    document.addEventListener("visibilitychange", this.visibility);
    this.message("DOOM", "Loading local shareware...");
    void this.load();
  }

  private createAudio(): DoomAudio {
    return new DoomAudio(message => {
      if (this.disposed || this.suspended) return;
      this.onAudioStatus(message);
      if (message) console.error(message);
    });
  }

  private message(title: string, detail: string): void {
    const surface = document.createElement("canvas");
    surface.width = 320; surface.height = 200;
    const ctx = surface.getContext("2d")!;
    ctx.fillStyle = "#080808"; ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = "#ddd"; ctx.font = "bold 24px monospace"; ctx.fillText(title, 14, 65);
    ctx.font = "11px monospace";
    const lines = detail.match(/.{1,43}/g) ?? [];
    lines.slice(0, 7).forEach((line, i) => ctx.fillText(line, 14, 94 + i * 13));
    this.pixels.set(ctx.getImageData(0, 0, 320, 200).data);
    this.texture.needsUpdate = true;
  }

  private async resource(name: string): Promise<ArrayBuffer> {
    const response = await fetch(`${import.meta.env.BASE_URL}doom/${name}`, { signal: this.abort.signal });
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    return response.arrayBuffer();
  }

  private async load(): Promise<void> {
    if (this.loading || this.disposed) return;
    this.loading = true;
    this.failed = false;
    try {
      const [wasm, wad] = await Promise.all([this.resource("wasmdoom.wasm"), this.resource("DOOM1.WAD")]);
      if (this.disposed) return;
      if (wad.byteLength !== 4196020 || new TextDecoder().decode(new Uint8Array(wad, 0, 4)) !== "IWAD") {
        throw new Error("Invalid original DOOM1.WAD");
      }
      const { instance } = await WebAssembly.instantiate(wasm, {});
      if (this.disposed) return;
      assertWasmdoomExports(instance.exports);
      const engine = instance.exports;
      const ptr = engine.wasmdoom_wad_alloc(wad.byteLength);
      if (!ptr) throw new Error("DOOM WAD allocation failed");
      new Uint8Array(engine.memory.buffer, ptr, wad.byteLength).set(new Uint8Array(wad));
      stageArgv(engine.memory, engine.wasmdoom_argv_ptr(), ["-mode", "shareware"]);
      const events = createEventDispatcher(engine);
      this.audio.register(events, engine.memory);
      events.register(EVENT.ERROR, view => {
        throw new Error(new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)));
      });
      events.register(EVENT.WARNING, view => {
        console.warn("[DOOM]", new TextDecoder().decode(new Uint8Array(view.buffer, view.byteOffset, view.byteLength)));
      });
      this.engine = engine;
      engine.wasmdoom_init();
      events.drain();
      engine.wasmdoom_snapshot_settings();
      const settings = new DataView(engine.memory.buffer, engine.wasmdoom_settings_ptr(), 52);
      settings.setInt32(32, 10, true);
      settings.setInt32(36, 0, true);
      settings.setUint32(48, 1 << 4, true);
      engine.wasmdoom_apply_settings();
      events.drain();
      const tick = () => {
        engine.wasmdoom_tick();
        events.drain();
        this.flushReleases();
      };
      tick();
      this.present();
      this.clock.reset(performance.now());
      const loop = () => {
        if (this.disposed || this.failed || this.suspended || document.hidden) return;
        try {
          if (this.clock.advance(performance.now(), tick)) this.present();
          this.timer = setTimeout(loop, TIC_MS / 2);
        } catch (error) {
          this.fail(error);
        }
      };
      this.tickLoop = loop;
      if (!document.hidden) loop();
    } catch (error) {
      if (!this.disposed) this.fail(error);
    } finally {
      this.loading = false;
    }
  }

  private present(): void {
    const engine = this.engine!;
    const indices = new Uint8Array(engine.memory.buffer, engine.wasmdoom_get_framebuffer(), 320 * 200);
    const palette = new Uint8Array(engine.memory.buffer, engine.wasmdoom_get_palette(), 768);
    if (expandFrame(indices, palette, this.pixels)) this.texture.needsUpdate = true;
  }

  private fail(error: unknown): void {
    this.failed = true;
    clearTimeout(this.timer);
    this.tickLoop = null;
    this.abort.abort();
    this.release();
    this.engine = null;
    this.audio.setPaused(true);
    const detail = `${String(error)}. Click badge to retry.`;
    this.message("DOOM load error", detail);
    console.error("[DOOM]", error);
  }

  private gesture = (): void => {
    if (this.suspended) return;
    this.canvas.focus({ preventScroll: true });
    if (this.failed && !this.loading) {
      this.abort = new AbortController();
      this.audio.dispose();
      this.audio = this.createAudio();
      this.message("DOOM", "Retrying local shareware...");
      void this.load();
    }
    this.audio.start();
  };

  private keydown = (event: KeyboardEvent): void => {
    if (this.suspended || document.activeElement !== this.canvas || event.metaKey || event.altKey) return;
    if (KEY_MAP[event.code] === undefined) return;
    event.preventDefault();
    this.audio.start();
    if (this.engine && !event.repeat) this.input.press(event.code);
  };

  private keyup = (event: KeyboardEvent): void => {
    if (this.input.release(event.code)) event.preventDefault();
  };

  private flushReleases(): void {
    for (const key of this.pendingUps) this.engine?.wasmdoom_keyup(key);
    this.pendingUps.clear();
  }

  private release = (): void => {
    this.input.releaseAll();
    this.flushReleases();
  };

  private visibility = (): void => {
    this.release();
    clearTimeout(this.timer);
    this.clock.reset(performance.now());
    this.audio.setPaused(document.hidden || this.suspended);
    if (!document.hidden && !this.suspended) this.tickLoop?.();
  };

  /** Preserve the engine and framebuffer while another source owns the display. */
  setSuspended(suspended: boolean): void {
    if (this.disposed || this.suspended === suspended) return;
    this.suspended = suspended;
    this.release();
    clearTimeout(this.timer);
    this.clock.reset(performance.now());
    this.audio.setPaused(suspended || document.hidden);
    this.canvas.setAttribute("aria-label", suspended
      ? "Video badge. Second physical button returns to DOOM. Drag rotates badge."
      : "DOOM badge. Click for keyboard and audio; Escape opens menu. Drag rotates badge.");
    if (!suspended && !document.hidden) this.tickLoop?.();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abort.abort();
    clearTimeout(this.timer);
    this.tickLoop = null;
    this.release();
    this.canvas.removeEventListener("pointerdown", this.gesture);
    this.canvas.removeEventListener("keydown", this.keydown);
    this.canvas.removeEventListener("keyup", this.keyup);
    this.canvas.removeEventListener("blur", this.release);
    window.removeEventListener("blur", this.release);
    document.removeEventListener("visibilitychange", this.visibility);
    if (this.previousTabIndex === null) this.canvas.removeAttribute("tabindex");
    else this.canvas.setAttribute("tabindex", this.previousTabIndex);
    if (this.previousLabel === null) this.canvas.removeAttribute("aria-label");
    else this.canvas.setAttribute("aria-label", this.previousLabel);
    this.engine = null;
    this.audio.dispose();
    this.texture.dispose();
  }
}
