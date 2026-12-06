/**
 * Roadside sprite painter. Sprites are drawn inside the same far→near
 * segment pass as the road rows, so a nearer crest correctly hides sprites
 * behind it (spec §9: "scale with depth and clip correctly against terrain").
 *
 * Trees and billboards carry day/night variants; `darkness` (0 = day,
 * 1 = night) crossfades between them so lighting changes stay smooth
 * instead of popping at a threshold.
 */

import type { ProjectionParams } from '../math/projection';
import type { RoadsideFeature } from '../world/features';
import type { SegmentFrame } from './road';
import type { SpriteSet } from './sprites';
import { fogAlphaFor } from './fog';

/** World heights per sprite kind (trees by size variant). */
const TREE_WORLD_HEIGHTS = [450, 750, 1100] as const;
const POST_WORLD_HEIGHT = 350;
const LAMP_WORLD_HEIGHT = 950;
/** Billboard panels are sized in sprite px × this world-per-px factor. */
const BILLBOARD_WORLD_PER_PX = 30;

export function paintSegmentSprites(
  ctx: CanvasRenderingContext2D,
  params: ProjectionParams,
  sprites: SpriteSet,
  f: SegmentFrame,
  lampGlow: number,
  darkness: number,
  fog?: { color: string } | null,
): void {
  if (f.features.length === 0) return;
  const halfW = params.width / 2;
  const halfH = params.height / 2;

  for (const feat of f.features) {
    const spec = spriteSpec(sprites, feat);
    if (!spec) continue;
    const { day, night, worldH } = spec;

    const screenH = worldH * f.scaleN * halfH;
    if (screenH < spec.minScreenH) continue; // too small to read; skip cleanly

    const xOff = feat.side * feat.offset * params.roadHalfWidth;
    const cx = params.width / 2 - f.xOffN * f.scaleN * halfW;
    const sx = Math.round(cx + xOff * f.scaleN * halfW);
    const sy = Math.round(f.yN - screenH);

    // Crossfade day/night variants smoothly with the lighting cycle.
    const dayAlpha = night ? 1 - darkness : 1;
    if (dayAlpha > 0.02) {
      blitSprite(ctx, day, sx, sy, screenH);
    }
    if (night && darkness > 0.02) {
      ctx.globalAlpha = darkness;
      blitSprite(ctx, night, sx, sy, screenH);
      ctx.globalAlpha = 1;
    }

    // Depth fog: distant sprites fade toward the fog colour so they don't
    // pop out of the fogged road behind them.
    if (fog) {
      const fa = fogAlphaFor(f.scaleN);
      if (fa > 0.05) {
        const sw = Math.max(1, Math.round(screenH * (day.width / day.height)));
        ctx.globalAlpha = fa;
        ctx.fillStyle = fog.color;
        ctx.fillRect(sx, sy, sw, screenH);
        ctx.globalAlpha = 1;
      }
    }

    // Night illumination: warm core + soft pixel halo at the lamp head.
    // Halo scales with the sprite so distant lamps stay 1–2 px dots.
    if (feat.kind === 'lamp' && lampGlow > 0.02) {
      const headX = sx + Math.round(screenH * 0.1);
      const headY = sy + Math.round(screenH * 0.15);
      const halo = Math.max(1, Math.round(screenH * 0.22));
      const core = Math.max(1, Math.round(screenH * 0.1));
      ctx.globalAlpha = lampGlow * 0.25;
      ctx.fillStyle = '#ffd27a';
      ctx.fillRect(headX - Math.floor(halo / 2), headY - Math.floor(halo / 2), halo + 1, halo + 1);
      ctx.globalAlpha = lampGlow * 0.9;
      ctx.fillRect(headX, headY, core, core);
      ctx.globalAlpha = 1;
    }
  }
}

function blitSprite(
  ctx: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  sx: number,
  sy: number,
  screenH: number,
): void {
  const screenW = Math.max(1, Math.round((screenH / img.height) * img.width));
  const h = Math.max(1, Math.round(screenH));
  ctx.drawImage(img, sx - Math.floor(screenW / 2), sy, screenW, h);
}

interface SpriteSpec {
  day: HTMLCanvasElement;
  night?: HTMLCanvasElement;
  worldH: number;
  /** Smallest on-screen height worth drawing (legibility floor). */
  minScreenH: number;
}

function spriteSpec(sprites: SpriteSet, feat: RoadsideFeature): SpriteSpec | null {
  switch (feat.kind) {
    case 'post':
      return { day: sprites.post, worldH: POST_WORLD_HEIGHT, minScreenH: 2 };
    case 'lamp':
      return { day: sprites.lamp, worldH: LAMP_WORLD_HEIGHT, minScreenH: 2 };
    case 'tree': {
      const tree = sprites.trees[feat.variant];
      return tree
        ? { day: tree.day, night: tree.night, worldH: TREE_WORLD_HEIGHTS[feat.variant] ?? 750, minScreenH: 3 }
        : null;
    }
    case 'billboard': {
      const board = sprites.billboards[feat.variant];
      if (!board) return null;
      // Pixel text needs ~10 px of panel height to read as a sign instead of
      // noise; below that, skip cleanly.
      return {
        day: board.day,
        night: board.night,
        worldH: board.day.height * BILLBOARD_WORLD_PER_PX,
        minScreenH: 10,
      };
    }
  }
}