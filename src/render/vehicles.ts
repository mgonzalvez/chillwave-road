/**
 * Vehicle sprite factory (v3 Phase 8): rear-view pixel art per class,
 * pre-rendered into offscreen canvases at init (class × colour × day/night).
 * Silhouettes are deliberately distinct at 384×216: sedan, coupe, hatch,
 * pickup, van, semi (trailer), bus.
 */

import { mixColors } from './palette';
import { VEHICLE_CLASSES, VEHICLE_COLORS } from '../world/traffic';

export interface VehicleSprite {
  day: HTMLCanvasElement;
  night: HTMLCanvasElement;
  /** World dimensions in units (~1 unit = 1 cm). */
  worldW: number;
  worldH: number;
}

export const BODY_COLORS = [
  '#b03a3a',
  '#3a6ab0',
  '#3aa06a',
  '#d0d0d8',
  '#2e2e36',
  '#d09a3a',
  '#7a4ab0',
  '#8a8f98',
] as const;

const GLASS = '#20283a';
const WHEEL = '#15161c';
const TAIL_DAY = '#8a2a24';
const TAIL_NIGHT = '#ff5a4a';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

type Draw = (ctx: CanvasRenderingContext2D, body: string, shade: string, light: string, tail: string) => void;

// Sprite pixel dims chosen so aspect matches the world dimensions below;
// volume cues (roof band, side shading, bumper) keep boxes from reading flat.
const CLASS_DRAW: Draw[] = [
  // 0 sedan 24×13
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(3, 1, 18, 1); // roof band
    ctx.fillStyle = GLASS; ctx.fillRect(4, 2, 16, 3); // rear glass
    ctx.fillStyle = body; ctx.fillRect(0, 5, 24, 6);
    ctx.fillStyle = shade; ctx.fillRect(0, 5, 1, 6); ctx.fillRect(23, 5, 1, 6); // sides
    ctx.fillStyle = shade; ctx.fillRect(0, 10, 24, 1); // lower shade
    ctx.fillStyle = tail; ctx.fillRect(1, 8, 2, 2); ctx.fillRect(21, 8, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(2, 11, 4, 2); ctx.fillRect(18, 11, 4, 2);
  },
  // 1 coupe 24×12 (low roof, spoiler)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = shade; ctx.fillRect(2, 2, 20, 1); // spoiler
    ctx.fillStyle = light; ctx.fillRect(5, 1, 14, 1);
    ctx.fillStyle = GLASS; ctx.fillRect(6, 2, 12, 2);
    ctx.fillStyle = body; ctx.fillRect(0, 4, 24, 6);
    ctx.fillStyle = shade; ctx.fillRect(0, 4, 1, 6); ctx.fillRect(23, 4, 1, 6);
    ctx.fillStyle = tail; ctx.fillRect(1, 7, 2, 2); ctx.fillRect(21, 7, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(2, 10, 4, 2); ctx.fillRect(18, 10, 4, 2);
  },
  // 2 hatchback 18×12 (tall glass)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(2, 1, 14, 1);
    ctx.fillStyle = GLASS; ctx.fillRect(3, 2, 12, 4);
    ctx.fillStyle = body; ctx.fillRect(0, 6, 18, 4);
    ctx.fillStyle = shade; ctx.fillRect(0, 6, 1, 4); ctx.fillRect(17, 6, 1, 4);
    ctx.fillStyle = tail; ctx.fillRect(1, 7, 2, 2); ctx.fillRect(15, 7, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 10, 4, 2); ctx.fillRect(13, 10, 4, 2);
  },
  // 3 pickup 26×17 (cab over open bed)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(7, 1, 12, 1);
    ctx.fillStyle = GLASS; ctx.fillRect(8, 2, 10, 3);
    ctx.fillStyle = body; ctx.fillRect(6, 5, 14, 2);
    ctx.fillStyle = body; ctx.fillRect(0, 7, 26, 7);
    ctx.fillStyle = shade; ctx.fillRect(2, 7, 22, 3); // bed interior
    ctx.fillStyle = shade; ctx.fillRect(0, 7, 1, 7); ctx.fillRect(25, 7, 1, 7);
    ctx.fillStyle = tail; ctx.fillRect(1, 10, 2, 2); ctx.fillRect(23, 10, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 14, 4, 3); ctx.fillRect(21, 14, 4, 3);
  },
  // 4 van 20×19 (tall box, roof + bumper)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(1, 1, 18, 1);
    ctx.fillStyle = GLASS; ctx.fillRect(2, 2, 16, 4);
    ctx.fillStyle = body; ctx.fillRect(0, 6, 20, 11);
    ctx.fillStyle = shade; ctx.fillRect(0, 6, 1, 11); ctx.fillRect(19, 6, 1, 11);
    ctx.fillStyle = tail; ctx.fillRect(1, 13, 2, 2); ctx.fillRect(17, 13, 2, 2);
    ctx.fillStyle = shade; ctx.fillRect(0, 16, 20, 1); // lower shade
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 17, 4, 2); ctx.fillRect(15, 17, 4, 2);
  },
  // 5 semi 26×24 (trailer rear, doors + markers)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(0, 1, 26, 1);
    ctx.fillStyle = body; ctx.fillRect(0, 2, 26, 19);
    ctx.fillStyle = shade; ctx.fillRect(12, 3, 2, 17); // door seam
    ctx.fillStyle = shade; ctx.fillRect(0, 2, 1, 19); ctx.fillRect(25, 2, 1, 19);
    ctx.fillStyle = '#d0b040'; // marker lights
    ctx.fillRect(2, 1, 1, 1); ctx.fillRect(12, 1, 2, 1); ctx.fillRect(23, 1, 1, 1);
    ctx.fillStyle = tail; ctx.fillRect(1, 18, 2, 3); ctx.fillRect(23, 18, 2, 3);
    ctx.fillStyle = shade; ctx.fillRect(0, 21, 26, 1); // underride bar shadow
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 22, 5, 2); ctx.fillRect(10, 22, 5, 2); ctx.fillRect(20, 22, 5, 2);
  },
  // 6 bus 26×27 (window band + skirt)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(0, 1, 26, 1);
    ctx.fillStyle = body; ctx.fillRect(0, 2, 26, 23);
    ctx.fillStyle = GLASS; ctx.fillRect(1, 4, 24, 5);
    ctx.fillStyle = shade; ctx.fillRect(0, 2, 1, 23); ctx.fillRect(25, 2, 1, 23);
    ctx.fillStyle = tail; ctx.fillRect(1, 20, 2, 3); ctx.fillRect(23, 20, 2, 3);
    ctx.fillStyle = shade; ctx.fillRect(0, 24, 26, 1); // skirt
    ctx.fillStyle = WHEEL; ctx.fillRect(2, 25, 4, 2); ctx.fillRect(20, 25, 4, 2);
  },
];

// World dimensions (units; ~1 unit = 1 cm). Widths are ~55-65% of a 500-unit
// lane — SNES-chunky rather than realistic-narrow.
const WORLD_W = [300, 290, 240, 320, 280, 320, 320];
const WORLD_H = [160, 140, 170, 210, 270, 300, 340];
/**
 * Player-car sprites (Phase 9 chase view): sedan class with three steering
 * frames (roof/glass shifted 1 px for lean). Brake lights are overlaid by
 * the renderer at the taillight coordinates below.
 */
export const PLAYER_TAILLIGHTS: readonly [number, number][] = [
  [1, 8],
  [21, 8],
];

export function buildPlayerSprites(): {
  left: HTMLCanvasElement;
  straight: HTMLCanvasElement;
  right: HTMLCanvasElement;
  worldW: number;
  worldH: number;
} {
  const make = (lean: -1 | 0 | 1): HTMLCanvasElement => {
    const [c, ctx] = makeCanvas(24, 13);
    const body = '#b03a3a';
    const shade = mixColors(body, '#000000', 0.35);
    const light = mixColors(body, '#ffffff', 0.25);
    const lx = lean;
    ctx.fillStyle = light; ctx.fillRect(3 + lx, 1, 18, 1);
    ctx.fillStyle = GLASS; ctx.fillRect(4 + lx, 2, 16, 3);
    ctx.fillStyle = body; ctx.fillRect(0, 5, 24, 6);
    ctx.fillStyle = shade; ctx.fillRect(0, 5, 1, 6); ctx.fillRect(23, 5, 1, 6);
    ctx.fillStyle = shade; ctx.fillRect(0, 10, 24, 1);
    ctx.fillStyle = TAIL_DAY; ctx.fillRect(1, 8, 2, 2); ctx.fillRect(21, 8, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(2, 11, 4, 2); ctx.fillRect(18, 11, 4, 2);
    return c;
  };
  return { left: make(-1), straight: make(0), right: make(1), worldW: 300, worldH: 160 };
}

const SPRITE_W = [24, 24, 18, 26, 20, 26, 26];
const SPRITE_H = [13, 12, 12, 17, 19, 24, 27];

export function buildVehicleSprites(): VehicleSprite[][] {
  const out: VehicleSprite[][] = [];
  for (let cls = 0; cls < VEHICLE_CLASSES; cls++) {
    const perColor: VehicleSprite[] = [];
    for (let color = 0; color < VEHICLE_COLORS; color++) {
      const bodyHex = BODY_COLORS[color];
      const draw = CLASS_DRAW[cls];
      const render = (night: boolean): HTMLCanvasElement => {
        const canvas = document.createElement('canvas');
        canvas.width = SPRITE_W[cls];
        canvas.height = SPRITE_H[cls];
        const cx = canvas.getContext('2d')!;
        cx.imageSmoothingEnabled = false;
        const body = night ? mixColors(bodyHex, '#0a0e18', 0.5) : bodyHex;
        const shade = mixColors(body, '#000000', 0.35);
        const light = mixColors(body, '#ffffff', 0.25);
        draw(cx, body, shade, light, night ? TAIL_NIGHT : TAIL_DAY);
        return canvas;
      };
      perColor.push({
        day: render(false),
        night: render(true),
        worldW: WORLD_W[cls],
        worldH: WORLD_H[cls],
      });
    }
    out.push(perColor);
  }
  return out;
}