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

type Draw = (ctx: CanvasRenderingContext2D, body: string, shade: string, light: string, tail: string) => void;

// Sprite pixel dims ≈ world size / 10 (1 px ≈ 10 cm), so aspect and world
// dimensions agree and vehicles sit ~half a lane wide.
const CLASS_DRAW: Draw[] = [
  // 0 sedan 22×14
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(2, 2, 18, 1);
    ctx.fillStyle = GLASS; ctx.fillRect(2, 3, 18, 3);
    ctx.fillStyle = body; ctx.fillRect(0, 6, 22, 6);
    ctx.fillStyle = shade; ctx.fillRect(0, 11, 22, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 8, 2, 2); ctx.fillRect(20, 8, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 12, 4, 2); ctx.fillRect(17, 12, 4, 2);
  },
  // 1 coupe 21×12 (low)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = GLASS; ctx.fillRect(4, 1, 13, 3);
    ctx.fillStyle = light; ctx.fillRect(4, 1, 13, 1);
    ctx.fillStyle = body; ctx.fillRect(0, 4, 21, 6);
    ctx.fillStyle = shade; ctx.fillRect(0, 9, 21, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 6, 2, 2); ctx.fillRect(19, 6, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(2, 10, 4, 2); ctx.fillRect(15, 10, 4, 2);
  },
  // 2 hatchback 17×15 (tall glass)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = GLASS; ctx.fillRect(2, 2, 13, 4);
    ctx.fillStyle = light; ctx.fillRect(2, 2, 13, 1);
    ctx.fillStyle = body; ctx.fillRect(0, 6, 17, 7);
    ctx.fillStyle = shade; ctx.fillRect(0, 12, 17, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 8, 2, 2); ctx.fillRect(15, 8, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 13, 4, 2); ctx.fillRect(12, 13, 4, 2);
  },
  // 3 pickup 24×19 (cab over open bed)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = GLASS; ctx.fillRect(6, 1, 12, 3);
    ctx.fillStyle = light; ctx.fillRect(6, 1, 12, 1);
    ctx.fillStyle = body; ctx.fillRect(5, 4, 14, 3);
    ctx.fillStyle = body; ctx.fillRect(0, 7, 24, 8);
    ctx.fillStyle = shade; ctx.fillRect(2, 7, 20, 3); // bed interior
    ctx.fillStyle = tail; ctx.fillRect(0, 11, 2, 2); ctx.fillRect(22, 11, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 15, 4, 3); ctx.fillRect(19, 15, 4, 3);
  },
  // 4 van 20×24 (tall box)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(0, 1, 20, 1);
    ctx.fillStyle = body; ctx.fillRect(0, 2, 20, 20);
    ctx.fillStyle = GLASS; ctx.fillRect(2, 3, 16, 4);
    ctx.fillStyle = shade; ctx.fillRect(0, 21, 20, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 16, 2, 2); ctx.fillRect(18, 16, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 22, 4, 2); ctx.fillRect(15, 22, 4, 2);
  },
  // 5 semi 24×27 (trailer rear)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = body; ctx.fillRect(0, 1, 24, 24);
    ctx.fillStyle = light; ctx.fillRect(0, 1, 24, 1);
    ctx.fillStyle = shade; ctx.fillRect(11, 2, 2, 22); // door seam
    ctx.fillStyle = shade; ctx.fillRect(0, 24, 24, 1);
    ctx.fillStyle = '#d0b040'; // marker lights
    ctx.fillRect(2, 1, 1, 1); ctx.fillRect(11, 1, 2, 1); ctx.fillRect(21, 1, 1, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 21, 2, 3); ctx.fillRect(22, 21, 2, 3);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 25, 5, 2); ctx.fillRect(10, 25, 5, 2); ctx.fillRect(18, 25, 5, 2);
  },
  // 6 bus 25×32 (window band)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(0, 1, 25, 1);
    ctx.fillStyle = body; ctx.fillRect(0, 2, 25, 27);
    ctx.fillStyle = GLASS; ctx.fillRect(1, 5, 23, 5);
    ctx.fillStyle = shade; ctx.fillRect(0, 28, 25, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 23, 2, 3); ctx.fillRect(23, 23, 2, 3);
    ctx.fillStyle = WHEEL; ctx.fillRect(2, 29, 4, 3); ctx.fillRect(19, 29, 4, 3);
  },
];

// World dimensions (units; ~1 unit = 1 cm). Widths keep vehicles about half
// a lane wide (lane ≈ 500 units); heights are rear-view heights.
const WORLD_W = [220, 210, 170, 240, 200, 240, 250];
const WORLD_H = [140, 120, 150, 190, 240, 270, 320];
const SPRITE_W = [22, 21, 17, 24, 20, 24, 25];
const SPRITE_H = [14, 12, 15, 19, 24, 27, 32];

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