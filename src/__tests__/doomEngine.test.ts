import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { assertWasmdoomExports } from "../doom/vendor/wasmdoom-exports";
import { assertWasmdoomMusicExports } from "../doom/vendor/wasmdoom-music-exports";
import { stageArgv } from "../doom/vendor/wasmdoom-host";
import { decodeEvent, EVENT, readEvents, type DecodedEvent } from "../doom/vendor/wasmdoom-events";

describe("bundled original DOOM engine and audio", () => {
  it("boots its authentic title then plays E1M1, movement, owned weapons and original OPL/SFX", async () => {
    const { instance } = await WebAssembly.instantiate(readFileSync("public/doom/wasmdoom.wasm"), {});
    assertWasmdoomExports(instance.exports);
    const engine = instance.exports;
    const wad = readFileSync("public/doom/DOOM1.WAD");
    const ptr = engine.wasmdoom_wad_alloc(wad.length);
    new Uint8Array(engine.memory.buffer, ptr, wad.length).set(wad);
    stageArgv(engine.memory, engine.wasmdoom_argv_ptr(), ["-mode", "shareware"]);
    const records: DecodedEvent[] = [];
    let instruments: Uint8Array | undefined;
    let song: Uint8Array | undefined;
    let sound: Uint8Array | undefined;
    const drain = () => {
      for (const { tag, payload } of readEvents(engine)) {
        if (tag === EVENT.ERROR) throw new Error(new TextDecoder().decode(
          new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength)));
        records.push(decodeEvent(tag, payload));
        if (tag === EVENT.MUSIC_SET_GENMIDI) instruments = new Uint8Array(
          engine.memory.buffer, payload.getUint32(0, true), payload.getInt32(4, true)).slice();
        if (tag === EVENT.MUSIC_REGISTER) song = new Uint8Array(
          engine.memory.buffer, payload.getUint32(4, true), payload.getInt32(8, true)).slice();
        if (tag === EVENT.SOUND_START) sound = new Uint8Array(
          engine.memory.buffer, payload.getUint32(8, true), payload.getInt32(12, true)).slice();
      }
      engine.wasmdoom_events_clear();
    };
    const tick = (count = 1) => {
      for (let i = 0; i < count; i++) { engine.wasmdoom_tick(); drain(); }
    };
    const press = (key: number, count = 3) => {
      engine.wasmdoom_keydown(key); tick(count); engine.wasmdoom_keyup(key); tick();
    };
    const player = () => {
      expect(engine.wasmdoom_snapshot_player()).toBe(1);
      const p = new DataView(engine.memory.buffer, engine.wasmdoom_player_snapshot_ptr(), 164);
      return { x: p.getInt32(128, true), y: p.getInt32(132, true),
        angle: p.getUint32(140, true), weapon: p.getInt32(12, true), ammo: p.getInt32(72, true) };
    };
    engine.wasmdoom_init(); drain(); tick(2);
    engine.wasmdoom_snapshot_settings();
    expect(new DataView(engine.memory.buffer, engine.wasmdoom_settings_ptr(), 52).getInt32(0, true)).toBe(3);
    expect(new Set(new Uint8Array(engine.memory.buffer, engine.wasmdoom_get_framebuffer(), 64000)).size).toBeGreaterThan(32);
    press(0x1b); press(0x0d); press(0x0d); press(0x0d); tick(140);
    expect(records.find(e => e.tag === EVENT.LEVEL_LOADED)?.fields).toMatchObject({ episode: 1, map: 1 });
    const start = player();
    press(0xad, 10); tick(25);
    expect(player().y).toBeGreaterThan(start.y);
    press(0xaf, 10); tick(25);
    expect(player().y).toBeLessThan(start.y + 100 * 65536);
    const beforeStrafe = player();
    press(0x2c, 8); tick(25);
    expect(player().x).toBeLessThan(beforeStrafe.x);
    press(0x2e, 8); tick(25);
    expect(player().x).toBeGreaterThan(beforeStrafe.x - 64 * 65536);
    press(0xac, 8);
    expect(player().angle).not.toBe(start.angle);
    press(49); tick(40);
    expect(player().weapon).toBe(0);
    press(50); tick(40);
    expect(player().weapon).toBe(1);
    const beforeFire = player().ammo;
    press(0x9d, 35); tick(10);
    expect(player().ammo).toBeLessThan(beforeFire);
    expect(records.some(e => e.tag === EVENT.WEAPON_FIRED)).toBe(true);
    expect(sound).toBeDefined();
    expect(new Set(sound!.subarray(8)).size).toBeGreaterThan(16);
    expect(instruments).toBeDefined();
    expect(song).toBeDefined();

    const musicInstance = await WebAssembly.instantiate(readFileSync("public/doom/wasmdoom.music.wasm"), {});
    assertWasmdoomMusicExports(musicInstance.instance.exports);
    const music = musicInstance.instance.exports;
    music.wasmdoom_music_init(48000);
    const stage = (bytes: Uint8Array) => {
      const address = music.wasmdoom_music_alloc(bytes.length);
      expect(address).not.toBe(0);
      new Uint8Array(music.memory.buffer, address, bytes.length).set(bytes);
      return address;
    };
    music.wasmdoom_music_set_genmidi(stage(instruments!), instruments!.length);
    music.wasmdoom_music_register(1, stage(song!), song!.length);
    music.wasmdoom_music_set_volume(15);
    music.wasmdoom_music_play(1, 1);
    let energy = 0;
    for (let i = 0; i < 100; i++) {
      const address = music.wasmdoom_music_render(128);
      const stereo = new Float32Array(music.memory.buffer, address, 256);
      for (const sample of stereo) energy += sample * sample;
    }
    expect(energy).toBeGreaterThan(0.01);
  });
});
