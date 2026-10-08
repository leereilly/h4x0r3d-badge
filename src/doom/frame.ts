// SPDX-License-Identifier: GPL-2.0-or-later
/** Expand Doom's indexed 320x200 frame, including palette-only damage flashes. */
export function expandFrame(indices: Uint8Array, palette: Uint8Array, rgba: Uint8Array): boolean {
  let changed = false;
  for (let i = 0; i < indices.length; i++) {
    const p = indices[i] * 3, o = i * 4;
    if (rgba[o] !== palette[p] || rgba[o + 1] !== palette[p + 1] ||
        rgba[o + 2] !== palette[p + 2] || rgba[o + 3] !== 255) {
      rgba[o] = palette[p]; rgba[o + 1] = palette[p + 1];
      rgba[o + 2] = palette[p + 2]; rgba[o + 3] = 255;
      changed = true;
    }
  }
  return changed;
}

export const TIC_MS = 1000 / 35;

export class DoomClock {
  private last = 0;
  private accumulated = 0;
  reset(now: number): void { this.last = now; this.accumulated = 0; }
  advance(now: number, tick: () => void): number {
    this.accumulated += Math.max(0, Math.min(now - this.last, TIC_MS * 5));
    this.last = now;
    let ticks = 0;
    while (this.accumulated >= TIC_MS) {
      tick();
      this.accumulated -= TIC_MS;
      ticks++;
    }
    return ticks;
  }
}
