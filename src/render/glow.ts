/**
 * Shared night lighting: the headlight pool projected on the road ahead of
 * a vehicle. Painted before the sprite inside the far→near pass, so nearer
 * segments still occlude it and the car sits on top of its own light.
 */

export function paintHeadlightPool(
  ctx: CanvasRenderingContext2D,
  cx: number,
  sy: number,
  screenW: number,
  h: number,
  darkness: number,
): void {
  ctx.fillStyle = '#ffd27a';
  for (let i = 0; i < 3; i++) {
    const w = Math.max(2, Math.round(screenW * (0.7 + i * 0.55)));
    const y = Math.round(sy - (i + 1) * h * 0.32);
    const hh = Math.max(1, Math.round(h * 0.34));
    ctx.globalAlpha = darkness * 0.11 * (1 - i * 0.22);
    ctx.fillRect(Math.round(cx - w / 2), y - hh, w, hh);
  }
  ctx.globalAlpha = 1;
}
