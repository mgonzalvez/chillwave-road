/**
 * Time-of-day palettes (spec §8). Eight art-direction clock anchors with
 * piecewise linear interpolation and wrap across midnight. Colours are
 * interpolated per channel; the anchors are placed so mid-transition values
 * stay perceptually plausible (no RGB mud).
 *
 * Skyline silhouettes (hill/far/facades/…) are part of the palette because
 * the skyline canvases are rebuilt whenever the quantised palette changes —
 * that keeps night lighting true to each phase instead of a flat overlay.
 */

import { CHILLWAVE } from './themes';

export interface Palette {
  t: number;
  skyTop: string;
  skyBottom: string;
  groundA: string;
  groundB: string;
  road: string;
  shoulder: string;
  rumbleA: string;
  rumbleB: string;
  laneLine: string;
  centerLine: string;
  hill: string;
  farCity: string;
  facades: [string, string, string, string];
  midWindow: string;
  midRoof: string;
  sun: string;
  moon: string;
  starAlpha: number;
  cloud: string;
  cloudAlpha: number;
  windowGlow: number;
  lampGlow: number;
  hazeAlpha: number;
}

type ColorKey = Exclude<keyof Palette, 't' | 'facades' | 'starAlpha' | 'cloudAlpha' | 'windowGlow' | 'lampGlow' | 'hazeAlpha'>;
type NumKey = 'starAlpha' | 'cloudAlpha' | 'windowGlow' | 'lampGlow' | 'hazeAlpha';

const COLOR_KEYS: ColorKey[] = [
  'skyTop', 'skyBottom', 'groundA', 'groundB', 'road', 'shoulder',
  'rumbleA', 'rumbleB', 'laneLine', 'centerLine', 'hill', 'farCity',
  'midWindow', 'midRoof', 'sun', 'moon', 'cloud',
];
const NUM_KEYS: NumKey[] = ['starAlpha', 'cloudAlpha', 'windowGlow', 'lampGlow', 'hazeAlpha'];

const rgbCache = new Map<string, [number, number, number]>();

function hexToRgb(hex: string): [number, number, number] {
  let rgb = rgbCache.get(hex);
  if (!rgb) {
    const n = parseInt(hex.slice(1), 16);
    rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    rgbCache.set(hex, rgb);
  }
  return rgb;
}

/** Linear per-channel mix of two hex colours. */
export function mixColors(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const bl = Math.round(b1 + (b2 - b1) * t);
  return `#${((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)}`;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Interpolated palette for a minute-of-day value, against a theme's
 * keyframe set (default: chillwave, the original palette — byte-identical
 * behaviour). Wraps across midnight: the segment after t=1440 runs into
 * the t=270 anchor of the next day.
 */
export function paletteAt(
  minutes: number,
  keyframes: readonly Palette[] = CHILLWAVE,
): Palette {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  // Times before the first anchor belong to the segment that starts at the
  // previous day's 00:00 anchor (t=1440).
  const K = keyframes;
  const m = wrapped < K[0].t ? wrapped + 1440 : wrapped;
  let i = 0;
  while (i + 1 < K.length && K[i + 1].t <= m) i++;
  const a = K[i];
  const b = i + 1 < K.length ? K[i + 1] : { ...K[0], t: K[0].t + 1440 };
  const span = b.t - a.t;
  const t = span > 0 ? (m - a.t) / span : 0;

  const out = { ...a, facades: [...a.facades] } as Palette & { facades: string[] };
  out.t = wrapped;
  for (const key of COLOR_KEYS) {
    (out as unknown as Record<string, unknown>)[key] = mixColors(a[key], b[key] as string, t);
  }
  for (let f = 0; f < 4; f++) {
    out.facades[f] = mixColors(a.facades[f], b.facades[f], t);
  }
  for (const key of NUM_KEYS) {
    out[key] = lerpNum(a[key], b[key], t);
  }
  return out;
}

/** Stable midday palette (kept for tests and as the default reference). */
export function dayPalette(): Palette {
  return paletteAt(720);
}

/** Quantised key of the skyline-relevant colours, for rebuild throttling. */
export function skylinePaletteKey(p: Palette): string {
  const q = (hex: string) => {
    const [r, g, b] = hexToRgb(hex);
    return `${r >> 4}${g >> 4}${b >> 4}`;
  };
  return [q(p.hill), q(p.farCity), ...p.facades.map(q), q(p.midWindow), q(p.midRoof)].join('|');
}