/**
 * Weather (Phase 11 add-on): fog and rain.
 *
 * Fog is depth fog: every row/sprite blends toward a fog colour as a
 * function of its projected depth. The colour ladder (road/ground/markings
 * mixed toward the fog colour at 16 levels) is rebuilt only when the
 * palette or the weather changes, so the hot row loop does arithmetic and
 * table lookups — no per-frame allocation, no per-row string mixing.
 *
 * Rain is a seeded streak field updated in place: 1×N drops with a fixed
 * slant, wrapped at the screen edges.
 */

import { clamp } from '../math/interpolation';
import { mixColors, type Palette } from './palette';
import { WEATHER } from '../config';

export interface FogLevel {
  groundA: string;
  groundB: string;
  road: string;
  shoulder: string;
  rumbleA: string;
  rumbleB: string;
  laneLine: string;
  centerLine: string;
}

export interface FogLadder {
  levels: FogLevel[];
  /** Flat fog colour for horizon bands and sprite overlays. */
  color: string;
}

export function buildFogLadder(palette: Palette): FogLadder {
  const color = mixColors(palette.skyBottom, '#dfe7ee', 0.55);
  const levels: FogLevel[] = [];
  const n = WEATHER.fogLevels;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    levels.push({
      groundA: mixColors(palette.groundA, color, t),
      groundB: mixColors(palette.groundB, color, t),
      road: mixColors(palette.road, color, t),
      shoulder: mixColors(palette.shoulder, color, t),
      rumbleA: mixColors(palette.rumbleA, color, t),
      rumbleB: mixColors(palette.rumbleB, color, t),
      laneLine: mixColors(palette.laneLine, color, t),
      centerLine: mixColors(palette.centerLine, color, t),
    });
  }
  return { levels, color };
}

/** Ladder index for a projected depth (cameraDepth = 1 → z = 1/scale). */
export function fogLevelFor(scale: number, levels: number): number {
  const z = 1 / Math.max(scale, 1e-9);
  const t = clamp((z - WEATHER.fogNear) / (WEATHER.fogFar - WEATHER.fogNear), 0, 1);
  return Math.round(t * (levels - 1));
}

/** Fog overlay alpha for a sprite at depth z (0 when clear/under near). */
export function fogAlphaFor(scale: number): number {
  const z = 1 / Math.max(scale, 1e-9);
  return clamp((z - WEATHER.fogNear) / (WEATHER.fogFar - WEATHER.fogNear), 0, 1) * 0.85;
}

export interface RainDrop {
  x: number;
  y: number;
  len: number;
  spd: number;
}

/** Seeded rain field; updated in place, wrapped at the edges. */
export function createRainField(seed: number, count: number, width: number, height: number): RainDrop[] {
  // Deterministic LCG (no dependency on the world RNG stream).
  let s = seed >>> 0;
  const next = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const drops: RainDrop[] = [];
  for (let i = 0; i < count; i++) {
    drops.push({
      x: Math.floor(next() * width),
      y: Math.floor(next() * height),
      len: 3 + Math.floor(next() * 4),
      spd: 150 + next() * 120,
    });
  }
  return drops;
}

export function updateRainField(
  drops: readonly RainDrop[],
  dt: number,
  width: number,
  height: number,
): void {
  for (const d of drops) {
    d.y += d.spd * dt;
    d.x += 18 * dt; // wind slant
    if (d.y > height) {
      d.y = -d.len;
      d.x = (d.x + 61) % width;
    }
    if (d.x >= width) d.x -= width;
  }
}

export function paintRain(
  ctx: CanvasRenderingContext2D,
  drops: readonly RainDrop[],
): void {
  ctx.globalAlpha = WEATHER.rainAlpha;
  ctx.fillStyle = '#bcd4e6';
  for (const d of drops) {
    const x = Math.round(d.x);
    const y = Math.round(d.y);
    ctx.fillRect(x, y, 1, d.len);
    ctx.fillRect(x + 1, y + d.len, 1, 1); // slant tip
  }
  ctx.globalAlpha = 1;
}
