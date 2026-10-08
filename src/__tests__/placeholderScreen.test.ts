import { describe, it, expect } from "vitest";
import { pulse, smoothstep, sweepProgress } from "../three/placeholderScreen";

describe("placeholder animation math", () => {
  it("pulse is a 0..1 triangle wave peaking at the half period", () => {
    const period = 2;
    expect(pulse(0, period)).toBeCloseTo(0, 5);
    expect(pulse(1, period)).toBeCloseTo(1, 5);
    expect(pulse(2, period)).toBeCloseTo(0, 5);
    expect(pulse(0.5, period)).toBeCloseTo(0.5, 5);
  });

  it("pulse stays within [0,1] across arbitrary times", () => {
    for (let t = -5; t <= 5; t += 0.137) {
      const v = pulse(t, 3.2);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });

  it("smoothstep clamps and eases", () => {
    expect(smoothstep(-1)).toBe(0);
    expect(smoothstep(2)).toBe(1);
    expect(smoothstep(0.5)).toBeCloseTo(0.5, 5);
  });

  it("sweepProgress moves monotonically from 0 to ~1 across the period", () => {
    const period = 4;
    expect(sweepProgress(0, period)).toBeCloseTo(0, 5);
    const quarter = sweepProgress(1, period);
    const half = sweepProgress(2, period);
    expect(half).toBeGreaterThan(quarter);
    expect(sweepProgress(3.99, period)).toBeGreaterThan(0.9);
  });
});
