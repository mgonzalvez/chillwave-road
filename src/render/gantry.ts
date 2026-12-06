/**
 * Start/finish gantry (v3 Phase 10): pre-rendered pixel sprite — two grey
 * posts, a dark banner beam with a checkered lower edge and FINISH text in
 * the 3×5 bitmap font. Built once at init, blitted scaled at the seam
 * segment inside the far→near pass (arcade mode only).
 */

import { drawText, textWidth } from '../world/font';

export const GANTRY_WIDTH = 96;
export const GANTRY_HEIGHT = 34;
/** Banner beam height in sprite px. */
const BEAM_H = 9;
/** Posts sit this far in from the sprite edges. */
const POST_INSET = 2;
const POST_W = 4;

export function buildGantry(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = GANTRY_WIDTH;
  c.height = GANTRY_HEIGHT;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = false;

  // Posts: grey shaft with a darker outer edge for a bit of shading.
  const postL = POST_INSET;
  const postR = GANTRY_WIDTH - POST_INSET - POST_W;
  ctx.fillStyle = '#4a4f5a';
  ctx.fillRect(postL, BEAM_H, POST_W, GANTRY_HEIGHT - BEAM_H);
  ctx.fillRect(postR, BEAM_H, POST_W, GANTRY_HEIGHT - BEAM_H);
  ctx.fillStyle = '#2c313c';
  ctx.fillRect(postL, BEAM_H, 1, GANTRY_HEIGHT - BEAM_H);
  ctx.fillRect(postR + POST_W - 1, BEAM_H, 1, GANTRY_HEIGHT - BEAM_H);
  // Post feet.
  ctx.fillStyle = '#20242c';
  ctx.fillRect(postL - 1, GANTRY_HEIGHT - 2, POST_W + 2, 2);
  ctx.fillRect(postR - 1, GANTRY_HEIGHT - 2, POST_W + 2, 2);

  // Beam: dark plate, FINISH text, checkered lower edge.
  ctx.fillStyle = '#20242c';
  ctx.fillRect(0, 0, GANTRY_WIDTH, BEAM_H);
  const label = 'FINISH';
  drawText(ctx, Math.round((GANTRY_WIDTH - textWidth(label)) / 2), 1, label, '#f2ead8');
  // Checkered edge: 3px cells alternating along the beam's bottom row pair.
  for (let x = 0; x < GANTRY_WIDTH; x += 3) {
    const light = (x / 3) % 2 === 0;
    ctx.fillStyle = light ? '#e8e6da' : '#15161c';
    ctx.fillRect(x, BEAM_H - 2, 3, 1);
    ctx.fillStyle = light ? '#15161c' : '#e8e6da';
    ctx.fillRect(x, BEAM_H - 1, 3, 1);
  }

  return c;
}
