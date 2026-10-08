/**
 * Geometry constants derived directly from the source GLB
 * (github_hackable_badge.glb), measured from POSITION accessor bounds.
 *
 * Overall model bounds (model space, millimetre-ish units):
 *   X: 0.10 .. 68.30   Y: 0.10 .. 112.00   Z: -3.30 .. 3.145
 *
 * The badge faces +Z (front soldermask artwork sits at Z = 2.12).
 * The display is recessed inside four bezel meshes:
 *   left.maxX = 8.50, right.minX = 56.80
 *   bottom.maxY = 8.10, top.minY = 41.90
 *   bezel Z range 2.20 .. 3.10
 */

/** Centre of the full model bounding box, used to recentre the badge at origin. */
export const MODEL_CENTER: readonly [number, number, number] = [34.2, 56.05, -0.0775];

/** Inner opening of the display bezel (model space). */
export const SCREEN_OPENING = {
  minX: 8.5,
  maxX: 56.8,
  minY: 8.1,
  maxY: 41.9,
  /** Base of the bezel recess. Front artwork is at 2.12. */
  surfaceZ: 2.2,
} as const;

/**
 * Small forward offset so the screen sits just above the front artwork
 * (Z = 2.12) and inside the bezel lip (top at 3.10) without z-fighting.
 */
export const SCREEN_FORWARD_OFFSET = 0.12;

/** Tiny inset so the lit plane tucks under the bezel lip instead of touching it. */
export const SCREEN_INSET = 0.6;

/** Base scale applied to the recentred badge group to frame it nicely. */
export const BADGE_SCALE = 0.1;

/** Idle auto-spin configuration. */
export const AUTO_SPIN = {
  /** Radians per second of gentle idle rotation. */
  speed: 0.35,
  /** Milliseconds of inactivity before auto-spin resumes after interaction. */
  resumeDelayMs: 4000,
} as const;

export interface ScreenPlacement {
  /** Local position of the screen plane relative to the recentred badge group. */
  position: [number, number, number];
  /** Width of the screen plane in model units (after inset). */
  width: number;
  /** Height of the screen plane in model units (after inset). */
  height: number;
  /** Width / height aspect ratio of the opening. */
  aspect: number;
}

/**
 * Pure helper: compute the screen plane placement relative to the recentred
 * badge group from the measured opening. Kept pure so it is unit-testable.
 */
export function computeScreenPlacement(
  opening: typeof SCREEN_OPENING = SCREEN_OPENING,
  center: readonly [number, number, number] = MODEL_CENTER,
  inset: number = SCREEN_INSET,
  forwardOffset: number = SCREEN_FORWARD_OFFSET,
): ScreenPlacement {
  const openWidth = opening.maxX - opening.minX;
  const openHeight = opening.maxY - opening.minY;
  const centerX = (opening.minX + opening.maxX) / 2;
  const centerY = (opening.minY + opening.maxY) / 2;

  const width = openWidth - inset * 2;
  const height = openHeight - inset * 2;

  return {
    position: [
      centerX - center[0],
      centerY - center[1],
      opening.surfaceZ - center[2] + forwardOffset,
    ],
    width,
    height,
    aspect: width / height,
  };
}
