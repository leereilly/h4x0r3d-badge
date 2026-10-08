import { describe, expect, it, vi } from "vitest";
import { DoomInput } from "../doom/input";
import { DoomClock, expandFrame, TIC_MS } from "../doom/frame";

describe("DOOM keyboard ownership", () => {
  it("reference-counts movement, fire and shift aliases without repeats or premature releases", () => {
    const down = vi.fn(), up = vi.fn();
    const input = new DoomInput(down, up);
    for (const code of ["KeyW", "KeyW", "ArrowUp", "ShiftLeft", "ShiftRight", "Space", "ControlLeft"]) input.press(code);
    expect(down.mock.calls).toEqual([[0xad], [0xb6], [0x9d]]);
    input.release("KeyW"); input.release("ShiftLeft"); input.release("Space");
    expect(up).not.toHaveBeenCalled();
    input.releaseAll();
    expect(up.mock.calls).toEqual([[0xad], [0xb6], [0x9d]]);
    input.release("ArrowUp");
    expect(up).toHaveBeenCalledTimes(3);
  });
  it("does not consume unrelated page keys", () => {
    const input = new DoomInput(vi.fn(), vi.fn());
    expect(input.press("F12")).toBe(false);
    expect(input.release("F12")).toBe(false);
  });
});

describe("independent 35 Hz clock", () => {
  it("ticks at fixed intervals regardless of presentation and drops hidden-tab backlog on reset", () => {
    const clock = new DoomClock(), tick = vi.fn();
    clock.reset(100);
    expect(clock.advance(100 + TIC_MS / 2, tick)).toBe(0);
    expect(clock.advance(100 + TIC_MS * 2 + 1, tick)).toBe(2);
    clock.reset(10000);
    expect(clock.advance(10001, tick)).toBe(0);
    expect(clock.advance(12000, tick)).toBeLessThanOrEqual(5);
  });
});

describe("reusable palette framebuffer", () => {
  it("uploads only changed pixels and catches palette-only changes", () => {
    const indices = new Uint8Array([0, 1]);
    const palette = new Uint8Array([10, 20, 30, 40, 50, 60]);
    const rgba = new Uint8Array(8);
    expect(expandFrame(indices, palette, rgba)).toBe(true);
    expect([...rgba]).toEqual([10, 20, 30, 255, 40, 50, 60, 255]);
    expect(expandFrame(indices, palette, rgba)).toBe(false);
    palette[3] = 80;
    expect(expandFrame(indices, palette, rgba)).toBe(true);
    expect(rgba[4]).toBe(80);
  });
});
