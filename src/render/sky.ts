/**
 * Sky layer (polish: renderer split, backlog follow-up). Owns everything
 * above the skyline join: gradient, stars, sun/moon discs, cloud banks.
 * Pure functions over explicit inputs — the renderer keeps the state
 * (seeded fields, skyline layers) and calls paintSky once per frame.
 */

import { clamp } from '../math/interpolation';
import { DEFAULTS } from '../config';
import type { ProjectionParams } from '../math/projection';
import { createRng } from '../world/seededRandom';
import { mixColors, type Palette } from './palette';

export interface Star {
  x: number;
  y: number;
  brightness: number;
}

export interface Cloud {
  x: number;
  y: number;
  rects: { dx: number; dy: number; w: number; h: number }[];
}

/** Seeded static star field (no per-frame RNG). */
export function createStarField(params: ProjectionParams, count: number): Star[] {
  const rng = createRng(DEFAULTS.worldSeed + 3);
  return Array.from({ length: count }, () => ({
    x: rng.int(0, params.width - 1),
    y: rng.int(0, params.horizonY - 8),
    brightness: rng.range(0.4, 1),
  }));
}

/** Seeded cloud banks with independent slow drift (drift applied at paint). */
export function createCloudBanks(params: ProjectionParams, count: number): Cloud[] {
  const rng = createRng(DEFAULTS.worldSeed + 4);
  return Array.from({ length: count }, () => {
    const w = rng.int(16, 34);
    const rects = [
      { dx: 0, dy: 0, w, h: rng.int(3, 4) },
      { dx: rng.int(2, 6), dy: -rng.int(2, 3), w: rng.int(8, Math.max(9, w - 8)), h: 3 },
      { dx: rng.int(4, 10), dy: -rng.int(4, 5), w: rng.int(5, 10), h: 2 },
    ];
    return {
      x: rng.int(0, 767),
      y: rng.int(12, params.horizonY - 34),
      rects,
    };
  });
}

function drawDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string,
  alpha: number,
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let dy = -r; dy <= r; dy++) {
    const w = Math.floor(Math.sqrt(r * r - dy * dy));
    ctx.fillRect(cx - w, cy + dy, 2 * w + 1, 1);
  }
  ctx.globalAlpha = 1;
}

/** Pixel-disc sun/moon with palette-driven tint and horizon fade. */
function drawCelestial(ctx: CanvasRenderingContext2D, params: ProjectionParams, palette: Palette): void {
  const { width, horizonY } = params;
  const minutes = palette.t;

  // Sun: 05:30 → 19:30.
  const sunT = (minutes - 330) / 840;
  if (sunT > 0 && sunT < 1) {
    const elev = Math.sin(Math.PI * sunT);
    const x = Math.round(30 + (width - 60) * sunT);
    const y = Math.round(horizonY - 6 - elev * (horizonY - 26));
    const alpha = clamp(elev * 3, 0, 1);
    drawDisc(ctx, x, y, 4, palette.sun, alpha);
    drawDisc(ctx, x, y, 2, mixColors(palette.sun, '#ffffff', 0.55), alpha);
  }

  // Moon: 19:30 → 05:30 (wraps midnight).
  const moonT = ((((minutes - 1170) % 1440) + 1440) % 1440) / 600;
  if (moonT > 0 && moonT < 1) {
    const elev = Math.sin(Math.PI * moonT);
    const x = Math.round(40 + (width - 80) * moonT);
    const y = Math.round(horizonY - 8 - elev * (horizonY - 34));
    const alpha = clamp(elev * 3, 0, 1);
    drawDisc(ctx, x, y, 3, palette.moon, alpha);
    drawDisc(ctx, x, y, 1, mixColors(palette.moon, '#ffffff', 0.3), alpha);
  }
}

export interface SkyPaint {
  params: ProjectionParams;
  palette: Palette;
  stars: Star[];
  clouds: Cloud[];
  showStars: boolean;
  showClouds: boolean;
  /** Simulated minutes — drives cloud drift. */
  minutes: number;
}

/**
 * Sky gradient → stars → celestial discs → clouds, in that order. The ground
 * bands paint over everything below the horizon, so the gradient covers the
 * whole frame (no transparent rows at the skyline join).
 */
export function paintSky(ctx: CanvasRenderingContext2D, s: SkyPaint): void {
  const { width, horizonY } = s.params;
  const palette = s.palette;

  const grad = ctx.createLinearGradient(0, 0, 0, horizonY + 1);
  grad.addColorStop(0, palette.skyTop);
  grad.addColorStop(1, palette.skyBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, s.params.height);

  // Stars (static field, no twinkle; fade in after dusk).
  if (s.showStars && palette.starAlpha > 0.02) {
    ctx.fillStyle = '#e8ecf2';
    for (const st of s.stars) {
      ctx.globalAlpha = palette.starAlpha * st.brightness;
      ctx.fillRect(st.x, st.y, 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  drawCelestial(ctx, s.params, palette);

  // Cloud banks with independent slow drift.
  if (s.showClouds && palette.cloudAlpha > 0.02) {
    const drift = s.minutes * 0.5;
    ctx.fillStyle = palette.cloud;
    ctx.globalAlpha = palette.cloudAlpha;
    for (const c of s.clouds) {
      const cx = ((c.x + drift) % 768 + 768) % 768;
      for (const k of [-1, 0, 1]) {
        const bx = cx + k * 768;
        if (bx > width || bx + 40 < 0) continue;
        for (const r of c.rects) ctx.fillRect(bx + r.dx, c.y + r.dy, r.w, r.h);
      }
    }
    ctx.globalAlpha = 1;
  }
}