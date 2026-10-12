import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  BADGE_EDITIONS,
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

  describe("badge edition geometry", () => {
    it.each(["2025", "2026"] as const)("centers and frames the actual %s GLB in the shared viewer", edition => {
      const badge = BADGE_EDITIONS[edition];
      const bytes = readFileSync(`public/models/${badge.modelFile}`);
      const gltf: {
        accessors: { min: number[]; max: number[] }[];
        meshes: { primitives: { attributes: { POSITION: number } }[] }[];
      } = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
      const bounds = gltf.meshes.flatMap(mesh =>
        mesh.primitives.map(primitive => gltf.accessors[primitive.attributes.POSITION]));
      for (let axis = 0; axis < 3; axis++) {
        const min = Math.min(...bounds.map(bound => bound.min[axis]));
        const max = Math.max(...bounds.map(bound => bound.max[axis]));
        expect(badge.center[axis] * badge.scale).toBeCloseTo((min + max) / 2 * badge.scale, 4);
        if (axis === 1) {
          expect((max - min) * badge.scale).toBeGreaterThan(10);
          expect((max - min) * badge.scale).toBeLessThan(12);
        }
      }
    });

    it("fills the entire measured 2025 bezel opening with the DOOM plane", () => {
      const badge = BADGE_EDITIONS["2025"];
      const p = computeScreenPlacement(badge.opening, badge.center, badge.inset, badge.forwardOffset);
      const x = p.position[0] + badge.center[0], y = p.position[1] + badge.center[1];
      expect(p.width).toBeCloseTo(48.3, 5);
      expect(p.height).toBeCloseTo(33.8, 5);
      expect(x - p.width / 2).toBeCloseTo(SCREEN_OPENING.minX, 5);
      expect(x + p.width / 2).toBeCloseTo(SCREEN_OPENING.maxX, 5);
      expect(y - p.height / 2).toBeCloseTo(SCREEN_OPENING.minY, 5);
      expect(y + p.height / 2).toBeCloseTo(SCREEN_OPENING.maxY, 5);
    });

    it("places the 2026 DOOM plane over the real display artwork without covering its bezel", () => {
      const badge = BADGE_EDITIONS["2026"];
      const bytes = readFileSync(`public/models/${badge.modelFile}`);
      const gltf: {
        accessors: { min: number[]; max: number[] }[];
        materials: { name: string }[];
        meshes: { primitives: { material: number; attributes: { POSITION: number } }[] }[];
      } = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
      const display = gltf.meshes.flatMap(mesh => mesh.primitives)
        .find(primitive => gltf.materials[primitive.material].name === badge.screenArtworkMaterial)!;
      const bounds = gltf.accessors[display.attributes.POSITION];
      const p = computeScreenPlacement(badge.opening, badge.center, badge.inset, badge.forwardOffset);
      const x = p.position[0] + badge.center[0], y = p.position[1] + badge.center[1];
      expect(x).toBeCloseTo((bounds.min[0] + bounds.max[0]) / 2, 8);
      expect(y).toBeCloseTo((bounds.min[1] + bounds.max[1]) / 2, 8);
      expect(x - p.width / 2).toBeGreaterThan(bounds.min[0]);
      expect(x + p.width / 2).toBeLessThan(bounds.max[0]);
      expect(y - p.height / 2).toBeGreaterThan(bounds.min[1]);
      expect(y + p.height / 2).toBeLessThan(bounds.max[1]);
      expect(p.position[2] + badge.center[2]).toBeGreaterThan(bounds.max[2]);
      expect(p.width).toBeGreaterThan(p.height * 4 / 3);
    });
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
