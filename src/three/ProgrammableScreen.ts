import * as THREE from "three";

/**
 * A frame of state passed to a screen renderer on every draw.
 */
export interface ScreenFrame {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  /** Seconds since the screen started (frozen when static). */
  time: number;
  /** Monotonic delta in seconds since the previous draw. */
  delta: number;
}

/**
 * A renderer paints the offscreen canvas. Returning nothing is fine; the engine
 * owns the canvas, the texture and the animation loop. This is the single
 * extension point future "content prompts" plug into — swap the renderer with
 * {@link ProgrammableScreen.setRenderer} and the surface updates live.
 */
export type ScreenRenderer = (frame: ScreenFrame) => void;

export interface ProgrammableScreenOptions {
  /** Backing canvas resolution in device pixels. */
  width?: number;
  height?: number;
  /** When true, the loop does not run; a single frame is drawn at time 0. */
  static?: boolean;
  renderer?: ScreenRenderer;
}

/**
 * Owns an offscreen canvas and a {@link THREE.CanvasTexture}, plus the
 * requestAnimationFrame lifecycle that keeps them in sync. Designed to be the
 * stable, reusable "driver" for the badge's programmable display so that future
 * content can be added by only providing a new {@link ScreenRenderer}.
 */
export class ProgrammableScreen {
  readonly canvas: HTMLCanvasElement;
  readonly texture: THREE.CanvasTexture;

  private readonly ctx: CanvasRenderingContext2D;
  private renderer: ScreenRenderer;
  private isStatic: boolean;
  private rafId: number | null = null;
  private startTime = 0;
  private lastTime = 0;
  private disposed = false;

  constructor(options: ProgrammableScreenOptions = {}) {
    const width = options.width ?? 1024;
    const height = options.height ?? 720;

    this.canvas = createCanvas(width, height);
    const ctx = this.canvas.getContext("2d");
    if (!ctx) {
      throw new Error("ProgrammableScreen: unable to acquire 2D canvas context");
    }
    this.ctx = ctx;
    this.isStatic = options.static ?? false;
    this.renderer = options.renderer ?? (() => {});

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;

    // Always paint an initial frame so the surface is never blank.
    this.drawFrame(0, 0);
  }

  get width(): number {
    return this.canvas.width;
  }

  get height(): number {
    return this.canvas.height;
  }

  /** Swap the active renderer. Repaints immediately so changes are visible. */
  setRenderer(renderer: ScreenRenderer): void {
    this.renderer = renderer;
    if (this.isStatic) this.drawFrame(this.lastTime, 0);
  }

  /**
   * Toggle static mode. Static screens draw exactly one frame and stop the
   * animation loop (used for prefers-reduced-motion).
   */
  setStatic(isStatic: boolean): void {
    if (this.isStatic === isStatic) return;
    this.isStatic = isStatic;
    if (isStatic) {
      this.stop();
      this.drawFrame(this.lastTime, 0);
    } else {
      this.start();
    }
  }

  /** Start the animation loop (no-op when static or already running). */
  start(): void {
    if (this.disposed || this.isStatic || this.rafId !== null) return;
    this.startTime = now() - this.lastTime * 1000;
    const loop = () => {
      if (this.disposed) return;
      const elapsed = (now() - this.startTime) / 1000;
      const delta = Math.min(0.1, elapsed - this.lastTime);
      this.drawFrame(elapsed, delta);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  /** Pause the animation loop without disposing resources. */
  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private drawFrame(time: number, delta: number): void {
    this.lastTime = time;
    this.renderer({ ctx: this.ctx, width: this.width, height: this.height, time, delta });
    this.texture.needsUpdate = true;
  }

  /** Release GPU + RAF resources. Safe to call multiple times. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    this.texture.dispose();
  }
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas =
    typeof document !== "undefined"
      ? document.createElement("canvas")
      : ({ width: 0, height: 0, getContext: () => null } as unknown as HTMLCanvasElement);
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}
