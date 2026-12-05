/**
 * Roadside sprite painter. Sprites are drawn inside the same far→near
 * segment pass as the road rows, so a nearer crest correctly hides sprites
 * behind it (spec §9: "scale with depth and clip correctly against terrain").
 */

import { FEATURES } from '../config';
import type { ProjectionParams } from '../math/projection';
import type { RoadsideFeature } from '../world/features';
import type { SegmentFrame } from './road';
import type { SpriteSet } from './sprites';

/** World heights per kind, and lateral offset fractions of road half-width. */
const KIND_SPEC: Record<RoadsideFeature['kind'], { worldH: number; offset: number }> = {
  post: { worldH: FEATURES.postWorldHeight, offset: FEATURES.postOffset },
  lamp: { worldH: FEATURES.lampWorldHeight, offset: FEATURES.lampOffset },
};

export function paintSegmentSprites(
  ctx: CanvasRenderingContext2D,
  params: ProjectionParams,
  sprites: SpriteSet,
  f: SegmentFrame,
  lampGlow: number,
): void {
  if (f.features.length === 0) return;
  const halfW = params.width / 2;
  const halfH = params.height / 2;

  for (const feat of f.features) {
    const sprite = feat.kind === 'post' ? sprites.post : sprites.lamp;
    const spec = KIND_SPEC[feat.kind];

    const screenH = spec.worldH * f.scaleN * halfH;
    if (screenH < 2) continue; // too small to read; skip cleanly

    const screenW = Math.max(1, Math.round((screenH / sprite.height) * sprite.width));
    const h = Math.max(1, Math.round(screenH));

    const xOff = feat.side * spec.offset * params.roadHalfWidth;
    const cx = params.width / 2 - f.xOffN * f.scaleN * halfW;
    const sx = Math.round(cx + xOff * f.scaleN * halfW - screenW / 2);
    const sy = Math.round(f.yN - h);

    ctx.drawImage(sprite, sx, sy, screenW, h);

    // Night illumination: warm core + soft pixel halo at the lamp head.
    // Halo scales with the sprite so distant lamps stay 1–2 px dots.
    if (feat.kind === 'lamp' && lampGlow > 0.02) {
      const headX = sx + Math.round(screenW * 0.66);
      const headY = sy + Math.round(h * 0.15);
      const halo = Math.max(1, Math.round(h * 0.22));
      const core = Math.max(1, Math.round(h * 0.1));
      ctx.globalAlpha = lampGlow * 0.25;
      ctx.fillStyle = '#ffd27a';
      ctx.fillRect(headX - Math.floor(halo / 2), headY - Math.floor(halo / 2), halo + 1, halo + 1);
      ctx.globalAlpha = lampGlow * 0.9;
      ctx.fillRect(headX, headY, core, core);
      ctx.globalAlpha = 1;
    }
  }
}