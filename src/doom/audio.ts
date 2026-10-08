// GPL-2.0-or-later: adapted from wasmdoom v0.0.2 web/src/doom-audio.ts.
import { EVENT, type EventDispatcher } from "./vendor/wasmdoom-events";
import type { MusicWorkletMessage } from "./vendor/music-worklet";
import workletURL from "./vendor/music-worklet.ts?worker&url";

type Voice = { source: AudioBufferSourceNode; gain: GainNode; pan: StereoPannerNode };
const gainOf = (v: number) => Math.max(0, Math.min(1, v / 127));
const panOf = (v: number) => Math.max(-1, Math.min(1, (v - 128) / 127));
const rateOf = (v: number) => Math.max(1, v) / 128;

export class DoomAudio {
  private context: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private buffers = new Map<number, AudioBuffer>();
  private voices = new Map<number, Voice>();
  private instruments: ArrayBuffer | null = null;
  private songs = new Map<number, ArrayBuffer>();
  private playing: { handle: number; looping: boolean; paused: boolean } | null = null;
  private volume = 15;
  private ready = false;
  private disposed = false;
  private abort = new AbortController();
  private paused = false;
  private readyTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private onStatus: (message: string) => void) {}

  private fail(message: string): void {
    if (this.disposed) return;
    clearTimeout(this.readyTimer);
    this.ready = false;
    if (this.node) {
      this.node.port.onmessage = null;
      this.node.port.close();
      this.node.disconnect();
      this.node = null;
    }
    for (const handle of this.voices.keys()) this.stopVoice(handle);
    void this.context?.close().catch(() => {});
    this.context = null;
    this.buffers.clear();
    this.onStatus(message);
  }

  private post(message: MusicWorkletMessage): void {
    if (this.ready && !this.disposed) this.node?.port.postMessage(message);
  }

  start(): void {
    if (this.disposed) return;
    try {
      if (!this.context) {
        this.context = new AudioContext();
        void this.setup(this.context).catch(error => this.fail(`Audio unavailable: ${String(error)}. Click to retry sound.`));
      }
      if (!this.paused) void this.context.resume().catch(error => {
        if (!this.disposed) this.onStatus(`Audio resume: ${String(error)}`);
      });
    } catch (error) {
      this.fail(`Audio unavailable: ${String(error)}. Click to retry sound.`);
    }
  }

  private async setup(context: AudioContext): Promise<void> {
    if (!context.audioWorklet) throw new Error("Music needs HTTPS or localhost");
    const response = await fetch(`${import.meta.env.BASE_URL}doom/wasmdoom.music.wasm`, { signal: this.abort.signal });
    if (!response.ok) throw new Error(`Music WASM HTTP ${response.status}`);
    const wasm = await response.arrayBuffer();
    await context.audioWorklet.addModule(workletURL);
    if (this.disposed) return;
    const node = new AudioWorkletNode(context, "wasmdoom.music", {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2],
    });
    this.node = node;
    node.connect(context.destination);
    node.onprocessorerror = () => this.fail("Music processor failed. Click to retry sound.");
    this.readyTimer = setTimeout(() => {
      if (!this.disposed && !this.ready) this.fail("Music initialization timed out. Click to retry sound.");
    }, 10000);
    node.port.onmessage = ({ data }) => {
      if (data.error) { this.fail(`Music error: ${data.err}. Click to retry sound.`); return; }
      if (!data.ready || this.disposed) return;
      clearTimeout(this.readyTimer);
      this.ready = true;
      this.onStatus("");
      if (this.instruments) this.post({ type: "setGenmidi", data: this.instruments });
      for (const [handle, bytes] of this.songs) this.post({ type: "register", handle, data: bytes });
      this.post({ type: "setVolume", volume: this.volume });
      if (this.playing) {
        this.post({ type: "play", handle: this.playing.handle, looping: this.playing.looping });
        if (this.playing.paused) this.post({ type: "pause", handle: this.playing.handle });
      }
    };
    node.port.postMessage({ type: "init", wasm }, [wasm]);
  }

  register(events: EventDispatcher, memory: WebAssembly.Memory): void {
    const copy = (ptr: number, len: number) => new Uint8Array(memory.buffer, ptr, len).slice().buffer;
    events.register(EVENT.SOUND_START, v => {
      const ctx = this.context;
      if (!ctx || ctx.state !== "running" || this.paused || this.disposed) return;
      const handle = v.getInt32(0, true), id = v.getInt32(4, true);
      const ptr = v.getUint32(8, true), len = v.getInt32(12, true);
      let buffer = this.buffers.get(id);
      if (!buffer) {
        if (len <= 8) return;
        const header = new DataView(memory.buffer, ptr, 8);
        const rate = header.getUint16(2, true) || 11025;
        const count = Math.min(len - 8, header.getUint32(4, true));
        if (count < 1) return;
        const raw = new Uint8Array(memory.buffer, ptr + 8, count);
        buffer = ctx.createBuffer(1, count, rate);
        const pcm = buffer.getChannelData(0);
        for (let i = 0; i < count; i++) pcm[i] = (raw[i] - 128) / 128;
        this.buffers.set(id, buffer);
      }
      this.stopVoice(handle);
      const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
      source.buffer = buffer;
      gain.gain.value = gainOf(v.getInt32(16, true));
      pan.pan.value = panOf(v.getInt32(20, true));
      source.playbackRate.value = rateOf(v.getInt32(24, true));
      source.connect(pan).connect(gain).connect(ctx.destination);
      const voice = { source, gain, pan };
      this.voices.set(handle, voice);
      source.onended = () => {
        source.disconnect(); pan.disconnect(); gain.disconnect();
        if (this.voices.get(handle) === voice) this.voices.delete(handle);
      };
      source.start();
    });
    events.register(EVENT.SOUND_STOP, v => this.stopVoice(v.getInt32(0, true)));
    events.register(EVENT.SOUND_UPDATE, v => {
      const voice = this.voices.get(v.getInt32(0, true));
      if (!voice) return;
      voice.gain.gain.value = gainOf(v.getInt32(4, true));
      voice.pan.pan.value = panOf(v.getInt32(8, true));
      voice.source.playbackRate.value = rateOf(v.getInt32(12, true));
    });
    events.register(EVENT.MUSIC_SET_GENMIDI, v => {
      this.instruments = copy(v.getUint32(0, true), v.getInt32(4, true));
      this.post({ type: "setGenmidi", data: this.instruments });
    });
    events.register(EVENT.MUSIC_REGISTER, v => {
      const handle = v.getInt32(0, true), data = copy(v.getUint32(4, true), v.getInt32(8, true));
      this.songs.set(handle, data);
      this.post({ type: "register", handle, data });
    });
    events.register(EVENT.MUSIC_PLAY, v => {
      this.playing = { handle: v.getInt32(0, true), looping: v.getInt32(4, true) !== 0, paused: false };
      this.post({ type: "play", ...this.playing });
    });
    for (const [tag, type] of [[EVENT.MUSIC_PAUSE, "pause"], [EVENT.MUSIC_RESUME, "resume"],
      [EVENT.MUSIC_STOP, "stop"], [EVENT.MUSIC_UNREGISTER, "unregister"]] as const) {
      events.register(tag, v => {
        const handle = v.getInt32(0, true);
        if (type === "unregister") this.songs.delete(handle);
        if (this.playing?.handle === handle) {
          if (type === "stop" || type === "unregister") this.playing = null;
          else this.playing.paused = type === "pause";
        }
        this.post({ type, handle });
      });
    }
    events.register(EVENT.MUSIC_SET_VOLUME, v => {
      this.volume = v.getInt32(0, true);
      this.post({ type: "setVolume", volume: this.volume });
    });
  }

  private stopVoice(handle: number): void {
    const voice = this.voices.get(handle);
    if (!voice) return;
    voice.source.onended = null;
    voice.source.stop();
    voice.source.disconnect(); voice.gain.disconnect(); voice.pan.disconnect();
    this.voices.delete(handle);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      for (const handle of this.voices.keys()) this.stopVoice(handle);
      void this.context?.suspend().catch(() => {});
    } else if (this.context) {
      void this.context.resume().catch(error => {
        if (!this.disposed) this.onStatus(`Audio resume: ${String(error)}`);
      });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.abort.abort();
    clearTimeout(this.readyTimer);
    for (const handle of this.voices.keys()) this.stopVoice(handle);
    if (this.node) {
      this.node.port.onmessage = null;
      this.node.port.close();
      this.node.disconnect();
    }
    void this.context?.close().catch(() => {});
    this.node = null; this.context = null;
    this.buffers.clear(); this.songs.clear(); this.instruments = null;
  }
}
