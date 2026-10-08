import type { ScreenRenderer, ScreenFrame } from "./ProgrammableScreen";

/**
 * Pure easing/animation helpers kept separate so they can be unit tested
 * without a canvas. These describe the placeholder's motion math.
 */

/** 0..1 triangle wave with the given period (seconds). */
export function pulse(time: number, period: number): number {
  const phase = ((time % period) + period) % period;
  const half = period / 2;
  return phase < half ? phase / half : 1 - (phase - half) / half;
}

/** Smoothstep interpolation of t in [0,1]. */
export function smoothstep(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

/** Vertical sweep position (0..1) that eases across then resets. */
export function sweepProgress(time: number, period: number): number {
  const phase = ((time % period) + period) % period;
  return smoothstep(phase / period);
}

const ACCENT = "#3fb950"; // measured, restrained display green
const INK = "#e9efe9";
const INK_DIM = "rgba(233, 239, 233, 0.5)";
const SCREEN_TOP = "#0c0f0d";
const SCREEN_BOTTOM = "#060807";

export interface PlaceholderOptions {
  label?: string;
  status?: string;
}

/**
 * Build the default programmable-screen placeholder renderer. It proves the
 * surface is *live* (a slow sweep, a soft breathing glow, a blinking cursor)
 * while staying restrained and fully legible as a single static frame for
 * reduced motion.
 */
export function createPlaceholderRenderer(options: PlaceholderOptions = {}): ScreenRenderer {
  const label = options.label ?? "H4X0R3D";
  const status = options.status ?? "READY";

  return ({ ctx, width, height, time }: ScreenFrame) => {
    ctx.clearRect(0, 0, width, height);

    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, SCREEN_TOP);
    bg.addColorStop(1, SCREEN_BOTTOM);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    drawDotGrid(ctx, width, height);

    // Soft, slow breathing glow — subtle, never neon.
    const glow = 0.5 + pulse(time, 4.5) * 0.5;
    const radial = ctx.createRadialGradient(
      width / 2,
      height * 0.44,
      0,
      width / 2,
      height * 0.44,
      width * 0.5,
    );
    radial.addColorStop(0, `rgba(63, 185, 80, ${0.1 * glow})`);
    radial.addColorStop(1, "rgba(63, 185, 80, 0)");
    ctx.fillStyle = radial;
    ctx.fillRect(0, 0, width, height);

    // Wordmark.
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = INK;
    ctx.shadowColor = "rgba(63, 185, 80, 0.55)";
    ctx.shadowBlur = 10 + pulse(time, 4.5) * 8;
    ctx.font = `600 ${Math.round(height * 0.16)}px "SF Mono", "JetBrains Mono", ui-monospace, "Courier New", monospace`;
    ctx.fillText(label, width / 2, height * 0.42);
    ctx.shadowBlur = 0;

    // Thin accent rule under the wordmark.
    const ruleW = width * 0.26;
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(width / 2 - ruleW / 2, height * 0.55);
    ctx.lineTo(width / 2 + ruleW / 2, height * 0.55);
    ctx.stroke();

    // Status line with blinking block cursor.
    ctx.font = `500 ${Math.round(height * 0.07)}px "SF Mono", "JetBrains Mono", ui-monospace, "Courier New", monospace`;
    ctx.fillStyle = ACCENT;
    const cursor = pulse(time, 1.0) > 0.5 ? " \u2588" : "  ";
    ctx.fillText(`${status}${cursor}`, width / 2, height * 0.66);

    // Technical sublabel.
    ctx.font = `500 ${Math.round(height * 0.045)}px "SF Mono", "JetBrains Mono", ui-monospace, "Courier New", monospace`;
    ctx.fillStyle = INK_DIM;
    ctx.fillText("PROGRAMMABLE DISPLAY", width / 2, height * 0.78);

    drawSweep(ctx, width, height, time);
  };
}

function drawDotGrid(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const step = Math.round(width / 26);
  ctx.fillStyle = "rgba(233, 239, 233, 0.05)";
  for (let y = step; y < height; y += step) {
    for (let x = step; x < width; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSweep(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  time: number,
): void {
  const y = sweepProgress(time, 6) * height;
  const band = height * 0.1;
  const grad = ctx.createLinearGradient(0, y - band, 0, y + band);
  grad.addColorStop(0, "rgba(63, 185, 80, 0)");
  grad.addColorStop(0.5, "rgba(63, 185, 80, 0.12)");
  grad.addColorStop(1, "rgba(63, 185, 80, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, y - band, width, band * 2);

  ctx.strokeStyle = "rgba(120, 220, 140, 0.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, y);
  ctx.lineTo(width, y);
  ctx.stroke();
}
