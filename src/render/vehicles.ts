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
  /** World height in units; width follows the sprite aspect. */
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

const CLASS_DRAW: Draw[] = [
  // 0 sedan 20×10
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = body; ctx.fillRect(0, 4, 20, 5);
    ctx.fillStyle = light; ctx.fillRect(2, 2, 16, 2);
    ctx.fillStyle = GLASS; ctx.fillRect(3, 2, 14, 2);
    ctx.fillStyle = shade; ctx.fillRect(0, 8, 20, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 6, 1, 2); ctx.fillRect(19, 6, 1, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 9, 3, 1); ctx.fillRect(16, 9, 3, 1);
  },
  // 1 coupe 20×8 (low wedge)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = shade; ctx.fillRect(0, 2, 20, 1);
    ctx.fillStyle = body; ctx.fillRect(0, 3, 20, 4);
    ctx.fillStyle = GLASS; ctx.fillRect(4, 1, 12, 2);
    ctx.fillStyle = light; ctx.fillRect(4, 1, 12, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 5, 1, 2); ctx.fillRect(19, 5, 1, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(2, 7, 3, 1); ctx.fillRect(15, 7, 3, 1);
  },
  // 2 hatchback 15×9 (tall window, short body)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = body; ctx.fillRect(0, 4, 15, 4);
    ctx.fillStyle = GLASS; ctx.fillRect(2, 1, 11, 3);
    ctx.fillStyle = light; ctx.fillRect(2, 1, 11, 1);
    ctx.fillStyle = shade; ctx.fillRect(0, 7, 15, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 5, 1, 2); ctx.fillRect(14, 5, 1, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 8, 3, 1); ctx.fillRect(11, 8, 3, 1);
  },
  // 3 pickup 22×10 (cab over open bed)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = GLASS; ctx.fillRect(5, 1, 12, 2);
    ctx.fillStyle = light; ctx.fillRect(5, 1, 12, 1);
    ctx.fillStyle = body; ctx.fillRect(4, 3, 14, 2);
    ctx.fillStyle = body; ctx.fillRect(0, 5, 22, 4);
    ctx.fillStyle = shade; ctx.fillRect(2, 5, 18, 2); // bed interior
    ctx.fillStyle = tail; ctx.fillRect(0, 7, 1, 2); ctx.fillRect(21, 7, 1, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 9, 3, 1); ctx.fillRect(18, 9, 3, 1);
  },
  // 4 van 18×12 (tall box)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(0, 1, 18, 1);
    ctx.fillStyle = body; ctx.fillRect(0, 2, 18, 9);
    ctx.fillStyle = GLASS; ctx.fillRect(2, 2, 14, 3);
    ctx.fillStyle = shade; ctx.fillRect(0, 10, 18, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 8, 1, 2); ctx.fillRect(17, 8, 1, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(1, 11, 3, 1); ctx.fillRect(14, 11, 3, 1);
  },
  // 5 semi 40×13 (box trailer, marker + tail lights)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = body; ctx.fillRect(0, 2, 40, 10);
    ctx.fillStyle = light; ctx.fillRect(0, 2, 40, 1);
    ctx.fillStyle = shade; ctx.fillRect(19, 3, 2, 8); // door seam
    ctx.fillStyle = shade; ctx.fillRect(0, 11, 40, 1);
    ctx.fillStyle = '#d0b040'; // marker lights
    ctx.fillRect(4, 2, 1, 1); ctx.fillRect(19, 2, 2, 1); ctx.fillRect(35, 2, 1, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 10, 2, 2); ctx.fillRect(38, 10, 2, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(2, 12, 4, 1); ctx.fillRect(18, 12, 4, 1); ctx.fillRect(34, 12, 4, 1);
  },
  // 6 bus 32×12 (window band)
  (ctx, body, shade, light, tail) => {
    ctx.fillStyle = light; ctx.fillRect(0, 1, 32, 1);
    ctx.fillStyle = body; ctx.fillRect(0, 2, 32, 9);
    ctx.fillStyle = GLASS; ctx.fillRect(1, 3, 30, 3);
    ctx.fillStyle = shade; ctx.fillRect(0, 10, 32, 1);
    ctx.fillStyle = tail; ctx.fillRect(0, 8, 1, 2); ctx.fillRect(31, 8, 1, 2);
    ctx.fillStyle = WHEEL; ctx.fillRect(2, 11, 3, 1); ctx.fillRect(27, 11, 3, 1);
  },
];

const WORLD_HEIGHTS = [480, 420, 440, 500, 620, 900, 700];
const SPRITE_W = [20, 20, 15, 22, 18, 40, 32];
const SPRITE_H = [10, 8, 9, 10, 12, 13, 12];

export function buildVehicleSprites(): VehicleSprite[][] {
  const out: VehicleSprite[][] = [];
  for (let cls = 0; cls < VEHICLE_CLASSES; cls++) {
    const perColor: VehicleSprite[] = [];
    for (let color = 0; color < VEHICLE_COLORS; color++) {
      const bodyHex = BODY_COLORS[color];
      const draw = CLASS_DRAW[cls];
      const w = SPRITE_W[cls];
      const h = SPRITE_H[cls];
      const render = (night: boolean): HTMLCanvasElement => {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const cx = canvas.getContext('2d')!;
        cx.imageSmoothingEnabled = false;
        const body = night ? mixColors(bodyHex, '#0a0e18', 0.5) : bodyHex;
        const shade = mixColors(body, '#000000', 0.35);
        const light = mixColors(body, '#ffffff', 0.25);
        draw(cx, body, shade, light, night ? TAIL_NIGHT : TAIL_DAY);
        return canvas;
      };
      perColor.push({ day: render(false), night: render(true), worldH: WORLD_HEIGHTS[cls] });
    }
    out.push(perColor);
  }
  return out;
}