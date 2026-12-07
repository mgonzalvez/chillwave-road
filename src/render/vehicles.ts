/**
 * Procedural vehicle + player sprites (v3 Phase 8, restyled in Phase 9).
 *
 * Rear-view pixel-art anatomy shared by every class:
 *  - tapered silhouette with chamfered corners (no rectangles);
 *  - vertical paint ramp: sheen (light) at the body top → mid → dark skirt,
 *    derived from the body colour so every palette reads as lit metal;
 *  - gradient glass with a 1px reflection streak and side mirrors;
 *  - bumper band with plate, wheel arches with tire + hub highlight;
 *  - taillight clusters with a brighter core pixel (and a glow dot at night);
 *  - class personality: trunk + plate (sedan), tall glass (hatch), roof rails
 *    (wagon/SUV), full-width tail bar + spoiler (sports), bed cavity (pickup),
 *    door split (van).
 *
 * Everything is drawn once at boot into small offscreen canvases and scaled
 * with nearest-neighbour at draw time.
 */

import { mixColors } from './palette';
import { drawText, textWidth } from '../world/font';
import {
  PLAYER_WORLD_H,
  PLAYER_WORLD_W,
  VEHICLE_WORLD_H,
  VEHICLE_WORLD_W,
} from '../world/carSizes';

const GLASS_TOP = '#3a4a66';
const GLASS_MID = '#232e46';
const GLASS_BOT = '#141c2e';
const GLASS_STREAK = '#5a6a8a';
const WHEEL = '#15161c';
const HUB = '#4a4e58';
const TAIL_DAY = '#8a2a24';
const TAIL_DAY_CORE = '#c05a50';
const TAIL_NIGHT = '#ff5a4a';
const TAIL_NIGHT_CORE = '#ffd0c0';
const PLATE = '#c8c8c0';
const PLATE_EDGE = '#6a6a64';

export const VEHICLE_COLORS = [
  '#b03a3a', // crimson
  '#c96a2e', // sunset
  '#2e8a8a', // teal
  '#3a5a9a', // navy
  '#7a3a8a', // plum
  '#b09a5a', // sand
  '#5a5f6a', // graphite
  '#4aa06a', // mint
] as const;

export type VehicleSprite = {
  day: HTMLCanvasElement;
  night: HTMLCanvasElement;
  /** World dimensions in units (~1 unit = 1 cm). */
  worldW: number;
  worldH: number;
};

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

interface Shade {
  light: string;
  mid: string;
  dark: string;
  skirt: string;
  tail: string;
  tailCore: string;
}

function shades(body: string, night: boolean): Shade {
  return {
    light: mixColors(body, '#ffffff', 0.22),
    mid: body,
    dark: mixColors(body, '#000000', 0.3),
    skirt: mixColors(body, '#000000', 0.45),
    tail: night ? TAIL_NIGHT : TAIL_DAY,
    tailCore: night ? TAIL_NIGHT_CORE : TAIL_DAY_CORE,
  };
}

type Ctx = CanvasRenderingContext2D;

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

/** Gradient glass block with a diagonal reflection streak. */
function glass(ctx: Ctx, x: number, y: number, w: number, h: number, s: Shade): void {
  for (let i = 0; i < h; i++) {
    const c = i === 0 ? GLASS_TOP : i === h - 1 ? GLASS_BOT : GLASS_MID;
    rect(ctx, x, y + i, w, 1, c);
  }
  // streak: one lighter pixel per row, sliding right→left
  const sx = x + w - 3;
  for (let i = 0; i < h; i++) {
    const px = sx - i;
    if (px >= x && px < x + w) rect(ctx, px, y + i, 1, 1, GLASS_STREAK);
  }
  void s;
}

/** Wheels with hub highlight; arch shadow row above is the caller's job. */
function wheels(ctx: Ctx, y: number, left: number, right: number, w = 4, h = 2): void {
  rect(ctx, left, y, w, h, WHEEL);
  rect(ctx, right, y, w, h, WHEEL);
  rect(ctx, left + 1, y, 1, 1, HUB);
  rect(ctx, right + 1, y, 1, 1, HUB);
}

/** Taillight cluster: outer cluster + brighter core pixel. */
function taillight(ctx: Ctx, x: number, y: number, w: number, h: number, s: Shade): void {
  rect(ctx, x, y, w, h, s.tail);
  rect(ctx, x + (w > 2 ? 1 : 0), y, w > 2 ? w - 2 : 1, h > 1 ? h - 1 : 1, s.tailCore);
}

function plate(ctx: Ctx, w: number, y: number): void {
  const x = Math.round(w / 2) - 2;
  rect(ctx, x, y, 4, 1, PLATE);
  rect(ctx, x, y, 4, 1, PLATE);
  rect(ctx, x - 1, y, 1, 1, PLATE_EDGE);
  rect(ctx, x + 4, y, 1, 1, PLATE_EDGE);
}

function bumper(ctx: Ctx, w: number, y: number, s: Shade, x0 = 0, x1 = w): void {
  rect(ctx, x0, y, x1 - x0, 1, s.dark);
  rect(ctx, x0, y + 1, x1 - x0, 1, s.skirt);
}

// ---------------------------------------------------------------- classes

function drawSedan(ctx: Ctx, w: number, s: Shade): void {
  rect(ctx, 3, 0, w - 6, 1, s.light); // roof sheen
  glass(ctx, 4, 1, w - 8, 3, s);
  rect(ctx, 1, 2, 1, 1, s.light); // mirrors
  rect(ctx, w - 2, 2, 1, 1, s.light);
  rect(ctx, 1, 4, w - 2, 1, s.light); // body top sheen
  rect(ctx, 0, 5, 1, 1, s.dark);
  rect(ctx, w - 1, 5, 1, 1, s.dark);
  rect(ctx, 0, 4, w, 1, mixColors(s.mid, '#ffffff', 0.1));
  rect(ctx, 0, 6, w, 1, s.mid);
  rect(ctx, 0, 7, w, 1, s.dark);
  rect(ctx, 0, 5, 1, 4, s.dark);
  rect(ctx, w - 1, 5, 1, 4, s.dark);
  taillight(ctx, 1, 7, 2, 2, s);
  taillight(ctx, w - 3, 7, 2, 2, s);
  rect(ctx, 4, 6, w - 8, 1, mixColors(s.mid, '#000000', 0.12)); // trunk seam
  bumper(ctx, w, 8, s);
  plate(ctx, w, 8);
  rect(ctx, 2, 10, 4, 1, s.skirt); // arch shadows
  rect(ctx, w - 6, 10, 4, 1, s.skirt);
  wheels(ctx, 11, 2, w - 6);
  rect(ctx, Math.round(w / 2) - 1, 10, 2, 1, WHEEL); // exhaust
}

function drawHatch(ctx: Ctx, w: number, s: Shade): void {
  rect(ctx, 4, 0, w - 8, 1, s.light);
  glass(ctx, 4, 1, w - 8, 4, s);
  rect(ctx, 1, 3, 1, 1, s.light);
  rect(ctx, w - 2, 3, 1, 1, s.light);
  rect(ctx, 0, 5, w, 1, mixColors(s.mid, '#ffffff', 0.1));
  rect(ctx, 0, 6, w, 1, s.mid);
  rect(ctx, 0, 7, w, 1, s.dark);
  rect(ctx, 0, 5, 1, 4, s.dark);
  rect(ctx, w - 1, 5, 1, 4, s.dark);
  taillight(ctx, 1, 7, 2, 2, s);
  taillight(ctx, w - 3, 7, 2, 2, s);
  bumper(ctx, w, 9, s);
  plate(ctx, w, 9);
  rect(ctx, 2, 11, 4, 1, s.skirt);
  rect(ctx, w - 6, 11, 4, 1, s.skirt);
  wheels(ctx, 11, 2, w - 6, 4, 2);
}

function drawWagon(ctx: Ctx, w: number, s: Shade): void {
  rect(ctx, 2, 0, 1, 1, s.dark); // rails
  rect(ctx, w - 3, 0, 1, 1, s.dark);
  rect(ctx, 3, 0, w - 6, 1, s.light);
  glass(ctx, 3, 1, w - 6, 4, s);
  rect(ctx, 0, 5, w, 1, mixColors(s.mid, '#ffffff', 0.1));
  rect(ctx, 0, 6, w, 1, s.mid);
  rect(ctx, 0, 7, w, 1, s.dark);
  rect(ctx, 0, 5, 1, 4, s.dark);
  rect(ctx, w - 1, 5, 1, 4, s.dark);
  taillight(ctx, 1, 7, 2, 2, s);
  taillight(ctx, w - 3, 7, 2, 2, s);
  bumper(ctx, w, 9, s);
  plate(ctx, w, 9);
  rect(ctx, 1, 10, 4, 1, s.skirt);
  rect(ctx, w - 5, 10, 4, 1, s.skirt);
  wheels(ctx, 10, 1, w - 5, 4, 2);
}

function drawSports(ctx: Ctx, w: number, s: Shade): void {
  rect(ctx, 3, 0, w - 6, 1, s.dark); // spoiler lip
  rect(ctx, 4, 1, 1, 1, s.dark); // supports
  rect(ctx, w - 5, 1, 1, 1, s.dark);
  rect(ctx, 6, 1, w - 12, 1, s.light);
  glass(ctx, 7, 2, w - 14, 2, s);
  rect(ctx, 2, 4, w - 4, 1, mixColors(s.mid, '#ffffff', 0.16));
  rect(ctx, 0, 5, w, 1, mixColors(s.mid, '#ffffff', 0.08));
  rect(ctx, 0, 6, w, 1, s.mid);
  taillight(ctx, 2, 6, w - 4, 2, s); // full-width tail bar
  rect(ctx, 0, 8, w, 1, s.skirt);
  rect(ctx, 2, 9, 4, 1, s.skirt);
  rect(ctx, w - 6, 9, 4, 1, s.skirt);
  wheels(ctx, 9, 3, w - 7, 4, 2);
  rect(ctx, Math.round(w / 2) - 2, 9, 1, 1, WHEEL); // dual exhaust
  rect(ctx, Math.round(w / 2) + 1, 9, 1, 1, WHEEL);
}

function drawSUV(ctx: Ctx, w: number, s: Shade): void {
  rect(ctx, 1, 0, 1, 1, s.dark); // rails
  rect(ctx, w - 2, 0, 1, 1, s.dark);
  rect(ctx, 2, 0, w - 4, 1, s.light);
  glass(ctx, 2, 1, w - 4, 4, s);
  rect(ctx, 0, 5, w, 1, mixColors(s.mid, '#ffffff', 0.1));
  rect(ctx, 0, 6, w, 2, s.mid);
  rect(ctx, 0, 8, w, 2, s.dark);
  rect(ctx, 0, 5, 1, 6, s.dark);
  rect(ctx, w - 1, 5, 1, 6, s.dark);
  taillight(ctx, 0, 6, 2, 3, s); // vertical clusters
  taillight(ctx, w - 2, 6, 2, 3, s);
  bumper(ctx, w, 10, s);
  plate(ctx, w, 10);
  rect(ctx, 2, 12, 4, 1, s.skirt);
  rect(ctx, w - 6, 12, 4, 1, s.skirt);
  wheels(ctx, 12, 2, w - 6, 4, 2);
}

function drawPickup(ctx: Ctx, w: number, s: Shade): void {
  rect(ctx, 6, 0, w - 12, 1, s.light); // cab roof
  glass(ctx, 6, 1, w - 12, 3, s);
  rect(ctx, 4, 3, 1, 1, s.light); // mirrors
  rect(ctx, w - 5, 3, 1, 1, s.light);
  rect(ctx, 0, 4, w, 1, mixColors(s.mid, '#ffffff', 0.1));
  rect(ctx, 0, 5, w, 4, s.mid);
  const liner = mixColors(s.mid, '#000000', 0.5);
  rect(ctx, 3, 5, w - 6, 3, liner); // bed cavity
  rect(ctx, 3, 5, w - 6, 1, mixColors(s.mid, '#ffffff', 0.12)); // bed rail
  rect(ctx, 0, 5, 3, 5, s.mid); // bed sides
  rect(ctx, w - 3, 5, 3, 5, s.mid);
  rect(ctx, 0, 5, 1, 5, s.dark);
  rect(ctx, w - 1, 5, 1, 5, s.dark);
  taillight(ctx, 1, 8, 2, 2, s);
  taillight(ctx, w - 3, 8, 2, 2, s);
  bumper(ctx, w, 10, s);
  rect(ctx, 3, 11, 4, 1, s.skirt);
  rect(ctx, w - 7, 11, 4, 1, s.skirt);
  wheels(ctx, 11, 3, w - 7, 4, 2);
}

function drawVan(ctx: Ctx, w: number, s: Shade): void {
  rect(ctx, 1, 0, w - 2, 1, s.light);
  glass(ctx, 2, 1, w - 4, 5, s);
  rect(ctx, Math.round(w / 2) - 1, 1, 2, 9, mixColors(s.mid, '#000000', 0.25)); // door split
  rect(ctx, 0, 6, w, 1, mixColors(s.mid, '#ffffff', 0.08));
  rect(ctx, 0, 7, w, 3, s.mid);
  rect(ctx, 0, 7, 1, 4, s.dark);
  rect(ctx, w - 1, 7, 1, 4, s.dark);
  taillight(ctx, 1, 8, 2, 2, s);
  taillight(ctx, w - 3, 8, 2, 2, s);
  bumper(ctx, w, 11, s);
  rect(ctx, 3, 13, 4, 1, s.skirt);
  rect(ctx, w - 7, 13, 4, 1, s.skirt);
  wheels(ctx, 13, 3, w - 7, 4, 2);
}

type KindDraw = (ctx: Ctx, w: number, s: Shade) => void;
const CAR_KINDS: readonly KindDraw[] = [
  drawSedan,
  drawHatch,
  drawWagon,
  drawSports,
  drawSUV,
  drawPickup,
  drawVan,
] as const;

const SPRITE_W = [24, 24, 18, 26, 20, 26, 26];
const SPRITE_H = [13, 13, 12, 11, 14, 13, 15];
// World size lives in world/carSizes.ts (DOM-free) so physics can share it.
// Size = sprite pixels × per-class scale, keeping pixel aspect square.

function makeKind(cls: number, color: string, night: boolean): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(SPRITE_W[cls], SPRITE_H[cls]);
  const body = night ? mixColors(color, '#0a0e18', 0.5) : color;
  CAR_KINDS[cls](ctx, SPRITE_W[cls], shades(body, night));
  return c;
}

/** [class][color] → day/night canvases + world size. */
export function buildVehicleSprites(): VehicleSprite[][] {
  const out: VehicleSprite[][] = [];
  for (let cls = 0; cls < CAR_KINDS.length; cls++) {
    const perColor: VehicleSprite[] = [];
    for (const color of VEHICLE_COLORS) {
      perColor.push({
        day: makeKind(cls, color, false),
        night: makeKind(cls, color, true),
        worldW: VEHICLE_WORLD_W[cls],
        worldH: VEHICLE_WORLD_H[cls],
      });
    }
    out.push(perColor);
  }
  return out;
}

// ---------------------------------------------------------------- player

export interface PlayerSprites {
  day: { left: HTMLCanvasElement; straight: HTMLCanvasElement; right: HTMLCanvasElement };
  night: { left: HTMLCanvasElement; straight: HTMLCanvasElement; right: HTMLCanvasElement };
  worldW: number;
  worldH: number;
  spriteW: number;
  spriteH: number;
  /** Brake-light overlay rects in sprite space: [x, y, w, h]. */
  tailLights: readonly (readonly [number, number, number, number])[];
}

export const PLAYER_SPRITE_W = 32;
export const PLAYER_SPRITE_H = 17;
export const PLAYER_TAILLIGHTS: readonly (readonly [number, number, number, number])[] = [
  [1, 7, 5, 2],
  [26, 7, 5, 2],
];

/** Player colour picker (settings `carColor`); default = the classic crimson. */
export const PLAYER_COLORS = [
  '#b03a3a', // crimson
  '#3a5a9a', // navy
  '#4aa06a', // mint
  '#c96a2e', // sunset
  '#7a3a8a', // plum
  '#5a5f6a', // graphite
] as const;
export const DEFAULT_CAR_COLOR: string = PLAYER_COLORS[0];
/** Joke-plate defaults + limit (3×5 font, 4 px advance → 7 glyphs in 28 px). */
export const DEFAULT_PLATE = 'PNP4LYF';
export const PLATE_MAX = 7;
const PLATE_INK = '#3a3a34';

/**
 * Hero coupe: fastback glass under a spoiler lip, wide light-bar taillights,
 * dual exhaust, sheen streak on the left fender, and a full-width plate band
 * carrying the customisation text. Lean frames shift the roof + glass group
 * by one pixel.
 */
function drawPlayerCar(ctx: Ctx, lean: -1 | 0 | 1, night: boolean, color: string, plate: string): void {
  const body = night ? mixColors(color, '#0a0e18', 0.5) : color;
  const s = shades(body, night);
  const dx = lean;
  const W = PLAYER_SPRITE_W;
  rect(ctx, 6 + dx, 0, W - 12, 1, s.dark); // spoiler lip
  rect(ctx, 7 + dx, 1, 1, 1, s.dark);
  rect(ctx, W - 8 + dx, 1, 1, 1, s.dark);
  rect(ctx, 8 + dx, 1, W - 16, 1, s.light);
  glass(ctx, 8 + dx, 2, W - 16, 3, s);
  rect(ctx, 2, 5, W - 4, 1, mixColors(s.mid, '#ffffff', 0.2));
  rect(ctx, 3, 5, 5, 1, mixColors(s.mid, '#ffffff', 0.35)); // sheen streak
  rect(ctx, 1, 6, W - 2, 1, mixColors(s.mid, '#ffffff', 0.08));
  rect(ctx, 1, 7, W - 2, 1, s.mid);
  rect(ctx, 0, 6, 1, 4, s.dark);
  rect(ctx, W - 1, 6, 1, 4, s.dark);
  const tail = s.tail;
  const core = s.tailCore;
  for (const [x, y, w, h] of PLAYER_TAILLIGHTS) {
    rect(ctx, x, y, w, h, tail);
    rect(ctx, x + 1, y, w - 2, h - 1, core);
  }
  rect(ctx, 1, 9, W - 2, 1, s.dark); // bumper
  // Plate band (rows 10–14) with the customisation text.
  rect(ctx, 2, 10, W - 4, 5, PLATE);
  rect(ctx, 1, 10, 1, 5, PLATE_EDGE);
  rect(ctx, W - 2, 10, 1, 5, PLATE_EDGE);
  const tw = textWidth(plate);
  drawText(ctx, Math.round((W - tw) / 2), 10, plate, PLATE_INK);
  rect(ctx, 1, 15, W - 2, 1, s.skirt);
  rect(ctx, 3, 16, 4, 1, s.skirt);
  rect(ctx, W - 7, 16, 4, 1, s.skirt);
  wheels(ctx, 15, 3, W - 7, 4, 2);
  rect(ctx, 13, 16, 1, 1, WHEEL); // dual exhaust
  rect(ctx, 18, 16, 1, 1, WHEEL);
}

export function buildPlayerSprites(color: string, plate: string): PlayerSprites {
  const mk = (lean: -1 | 0 | 1, night: boolean): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(PLAYER_SPRITE_W, PLAYER_SPRITE_H);
    drawPlayerCar(ctx, lean, night, color, plate);
    return c;
  };
  const set = (night: boolean) => ({
    left: mk(-1, night),
    straight: mk(0, night),
    right: mk(1, night),
  });
  return {
    day: set(false),
    night: set(true),
    worldW: PLAYER_WORLD_W,
    worldH: PLAYER_WORLD_H,
    spriteW: PLAYER_SPRITE_W,
    spriteH: PLAYER_SPRITE_H,
    tailLights: PLAYER_TAILLIGHTS,
  };
}