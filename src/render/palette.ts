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

/** Clock anchors (spec §8.1). t = minutes since midnight; last entry is
 *  1440 (= 00:00 deep night) so the wrap segment interpolates cleanly. */
const KEYFRAMES: Palette[] = [
  {
    t: 270, // 04:30 pre-dawn
    skyTop: '#0e1830', skyBottom: '#2a3f66',
    groundA: '#2c4436', groundB: '#283e31', road: '#33384a', shoulder: '#4a4a44',
    rumbleA: '#6e4a48', rumbleB: '#8f8d86', laneLine: '#b9b7ac', centerLine: '#8f7a35',
    hill: '#3c5a50', farCity: '#33465c', facades: ['#3e4c60', '#46536a', '#37445a', '#4e5a70'],
    midWindow: '#232c3c', midRoof: '#2b3546',
    sun: '#ffcf6e', moon: '#e8ecf2',
    starAlpha: 0.45, cloud: '#3a4a66', cloudAlpha: 0.5,
    windowGlow: 0.8, lampGlow: 0.9, hazeAlpha: 0.15,
  },
  {
    t: 360, // 06:00 sunrise
    skyTop: '#4a3f6b', skyBottom: '#e8896a',
    groundA: '#4a7a48', groundB: '#447243', road: '#43465a', shoulder: '#7c7264',
    rumbleA: '#96504c', rumbleB: '#c4bfb2', laneLine: '#d8d5c8', centerLine: '#b9973a',
    hill: '#5c8468', farCity: '#4c6478', facades: ['#5c6c84', '#68768c', '#526078', '#748094'],
    midWindow: '#33404f', midRoof: '#3d4a5c',
    sun: '#ffcf6e', moon: '#e8ecf2',
    starAlpha: 0.08, cloud: '#d8a08c', cloudAlpha: 0.7,
    windowGlow: 0.35, lampGlow: 0.4, hazeAlpha: 0.5,
  },
  {
    t: 540, // 09:00 morning
    skyTop: '#66a8d2', skyBottom: '#a6d2e6',
    groundA: '#58944f', groundB: '#528c4a', road: '#4a4c58', shoulder: '#8b8272',
    rumbleA: '#a8524e', rumbleB: '#d2cdc2', laneLine: '#e6e4d8', centerLine: '#d4ad38',
    hill: '#6a987e', farCity: '#56788e', facades: ['#667a92', '#74849a', '#5c6e84', '#8290a4'],
    midWindow: '#3a4858', midRoof: '#46546a',
    sun: '#fff0b8', moon: '#e8ecf2',
    starAlpha: 0, cloud: '#eef4f8', cloudAlpha: 0.8,
    windowGlow: 0, lampGlow: 0, hazeAlpha: 0.1,
  },
  {
    t: 720, // 12:00 midday
    skyTop: '#6aaed4', skyBottom: '#9ccfe4',
    groundA: '#5e9c59', groundB: '#579352', road: '#4c4c58', shoulder: '#8f8676',
    rumbleA: '#b0524e', rumbleB: '#d8d3c8', laneLine: '#e9e7da', centerLine: '#d9b23a',
    hill: '#6f9c85', farCity: '#5b7d94', facades: ['#6b7f96', '#7d8ea3', '#5d7186', '#8a99ac'],
    midWindow: '#3c4a5c', midRoof: '#4a5a6e',
    sun: '#fff0b8', moon: '#e8ecf2',
    starAlpha: 0, cloud: '#ffffff', cloudAlpha: 0.85,
    windowGlow: 0, lampGlow: 0, hazeAlpha: 0,
  },
  {
    t: 1020, // 17:00 golden hour
    skyTop: '#6f93bc', skyBottom: '#f0ae5e',
    groundA: '#5c9450', groundB: '#558b4a', road: '#4e4c56', shoulder: '#94887a',
    rumbleA: '#b25650', rumbleB: '#dcd6c8', laneLine: '#ece8d8', centerLine: '#e0b83e',
    hill: '#74997c', farCity: '#647c8c', facades: ['#75809a', '#848da2', '#68748c', '#9298ac'],
    midWindow: '#404a5a', midRoof: '#4e586c',
    sun: '#ffdf8c', moon: '#e8ecf2',
    starAlpha: 0, cloud: '#f8d8a8', cloudAlpha: 0.8,
    windowGlow: 0, lampGlow: 0, hazeAlpha: 0.35,
  },
  {
    t: 1140, // 19:00 sunset
    skyTop: '#383d6c', skyBottom: '#ef7850',
    groundA: '#46744a', groundB: '#406c44', road: '#42445a', shoulder: '#7c7268',
    rumbleA: '#9c5250', rumbleB: '#c8c2b6', laneLine: '#dcd8ca', centerLine: '#c09a38',
    hill: '#587c68', farCity: '#4a5c74', facades: ['#5a6880', '#66748a', '#505e76', '#727e92'],
    midWindow: '#303c4c', midRoof: '#3a4658',
    sun: '#ff9a5c', moon: '#e8ecf2',
    starAlpha: 0.12, cloud: '#e08878', cloudAlpha: 0.75,
    windowGlow: 0.5, lampGlow: 0.55, hazeAlpha: 0.5,
  },
  {
    t: 1260, // 21:00 night
    skyTop: '#0a1226', skyBottom: '#1a2a48',
    groundA: '#2e4a38', groundB: '#2a4433', road: '#313648', shoulder: '#484842',
    rumbleA: '#6a4846', rumbleB: '#8a8880', laneLine: '#b4b2a8', centerLine: '#8a7634',
    hill: '#38544c', farCity: '#2e4056', facades: ['#3a485c', '#424e64', '#344056', '#4a566a'],
    midWindow: '#202836', midRoof: '#283242',
    sun: '#ffcf6e', moon: '#e8ecf2',
    starAlpha: 0.8, cloud: '#2c3a54', cloudAlpha: 0.5,
    windowGlow: 0.9, lampGlow: 1, hazeAlpha: 0.12,
  },
  {
    t: 1440, // 00:00 deep night
    skyTop: '#060b18', skyBottom: '#12203a',
    groundA: '#26402f', groundB: '#223a2b', road: '#2b3040', shoulder: '#40403a',
    rumbleA: '#5e4240', rumbleB: '#7e7c76', laneLine: '#a8a69c', centerLine: '#7e6c30',
    hill: '#304a44', farCity: '#283850', facades: ['#344054', '#3c485e', '#2e3a50', '#445064'],
    midWindow: '#1c2430', midRoof: '#242e3c',
    sun: '#ffcf6e', moon: '#e8ecf2',
    starAlpha: 1, cloud: '#26334c', cloudAlpha: 0.45,
    windowGlow: 1, lampGlow: 1, hazeAlpha: 0.08,
  },
];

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
 * Interpolated palette for a minute-of-day value. Wraps across midnight:
 * the segment after t=1440 runs into the t=270 anchor of the next day.
 */
export function paletteAt(minutes: number): Palette {
  const wrapped = ((minutes % 1440) + 1440) % 1440;
  // Times before the first anchor belong to the segment that starts at the
  // previous day's 00:00 anchor (t=1440).
  const m = wrapped < KEYFRAMES[0].t ? wrapped + 1440 : wrapped;
  const K = KEYFRAMES;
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