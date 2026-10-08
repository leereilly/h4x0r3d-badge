// SPDX-License-Identifier: GPL-2.0-or-later
export const KEY_MAP: Readonly<Record<string, number>> = {
  KeyW: 0xad, ArrowUp: 0xad, KeyS: 0xaf, ArrowDown: 0xaf,
  KeyA: 0x2c, KeyD: 0x2e, ArrowLeft: 0xac, ArrowRight: 0xae,
  Space: 0x9d, ControlLeft: 0x9d, ControlRight: 0x9d,
  KeyE: 0x20, ShiftLeft: 0xb6, ShiftRight: 0xb6,
  Escape: 0x1b, Enter: 0x0d, NumpadEnter: 0x0d, Tab: 9,
  Digit1: 49, Digit2: 50, Digit3: 51, Digit4: 52,
  Digit5: 53, Digit6: 54, Digit7: 55, KeyY: 121, KeyN: 110,
  Minus: 45, Equal: 61, Backspace: 127,
};

export class DoomInput {
  private held = new Map<string, number>();
  constructor(private down: (key: number) => void, private up: (key: number) => void) {}

  press(code: string): boolean {
    const key = KEY_MAP[code];
    if (key === undefined) return false;
    if (this.held.has(code)) return true;
    if (![...this.held.values()].includes(key)) this.down(key);
    this.held.set(code, key);
    return true;
  }

  release(code: string): boolean {
    const key = KEY_MAP[code];
    if (key === undefined) return false;
    if (!this.held.delete(code)) return true;
    if (![...this.held.values()].includes(key)) this.up(key);
    return true;
  }

  releaseAll(): void {
    for (const key of new Set(this.held.values())) this.up(key);
    this.held.clear();
  }
}
