import { describe, it, expect } from "vitest";
import {
  computeScreenPlacement,
  SCREEN_OPENING,
  MODEL_CENTER,
} from "../constants/badge";

describe("computeScreenPlacement", () => {
  it("centers the plane within the measured bezel opening", () => {
    const p = computeScreenPlacement();
    const expectedX = (SCREEN_OPENING.minX + SCREEN_OPENING.maxX) / 2 - MODEL_CENTER[0];
    const expectedY = (SCREEN_OPENING.minY + SCREEN_OPENING.maxY) / 2 - MODEL_CENTER[1];
    expect(p.position[0]).toBeCloseTo(expectedX, 5);
    expect(p.position[1]).toBeCloseTo(expectedY, 5);
  });

  it("sits forward of the front artwork (z=2.12) without passing the bezel lip (z=3.10)", () => {
    const p = computeScreenPlacement();
    const worldZ = p.position[2] + MODEL_CENTER[2];
    expect(worldZ).toBeGreaterThan(2.12);
    expect(worldZ).toBeLessThan(3.1);
  });

  it("applies symmetric inset to width and height", () => {
    const inset = 1.0;
    const p = computeScreenPlacement(SCREEN_OPENING, MODEL_CENTER, inset, 0);
    const openWidth = SCREEN_OPENING.maxX - SCREEN_OPENING.minX;
    const openHeight = SCREEN_OPENING.maxY - SCREEN_OPENING.minY;
    expect(p.width).toBeCloseTo(openWidth - inset * 2, 5);
    expect(p.height).toBeCloseTo(openHeight - inset * 2, 5);
  });

  it("reports a landscape aspect ratio matching the opening", () => {
    const p = computeScreenPlacement();
    expect(p.aspect).toBeGreaterThan(1);
    expect(p.aspect).toBeCloseTo(p.width / p.height, 6);
  });
});
