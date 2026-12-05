/**
 * Procedural pixel-art roadside sprites. Each sprite is drawn once into a
 * small offscreen canvas and blitted with nearest-neighbour scaling, so
 * edges stay crisp at every depth (spec §9).
 */

import { mixColors } from './palette';
import { drawText, textWidth } from '../world/font';
import { EGG_BILLBOARDS, GENERIC_BILLBOARDS } from '../world/billboardContent';

export interface SpriteSet {
  post: HTMLCanvasElement;
  lamp: HTMLCanvasElement;
  sun: HTMLCanvasElement;
  moon: HTMLCanvasElement;
  /** Conifer trees, small→large, day + night variants. */
  trees: { day: HTMLCanvasElement; night: HTMLCanvasElement }[];
  /** Billboard panels (puns + easter eggs), day + night variants. */
  billboards: { day: HTMLCanvasElement; night: HTMLCanvasElement }[];
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

export function createSprites(): SpriteSet {
  // Delineator post: 3×12 px — white shaft, dark base, red reflector band.
  const [post, pctx] = makeCanvas(3, 12);
  pctx.fillStyle = '#2e2e36';
  pctx.fillRect(0, 10, 3, 2); // base
  pctx.fillStyle = '#e9e7da';
  pctx.fillRect(1, 1, 1, 9); // shaft
  pctx.fillStyle = '#b0524e';
  pctx.fillRect(0, 2, 3, 2); // reflector band

  // Highway lamp: 9×26 px — grey pole, arm, warm head.
  const [lamp, lctx] = makeCanvas(9, 26);
  lctx.fillStyle = '#3a3f4a';
  lctx.fillRect(3, 4, 2, 22); // pole
  lctx.fillRect(3, 3, 4, 2); // arm
  lctx.fillStyle = '#ffd27a';
  lctx.fillRect(6, 4, 3, 3); // head (glows at night via lampGlow)

  // Sun: 9×9 pixel disc with a brighter core.
  const [sun, sctx] = makeCanvas(9, 9);
  sctx.fillStyle = '#ffcf6e';
  sctx.fillRect(2, 0, 5, 9);
  sctx.fillRect(0, 2, 9, 5);
  sctx.fillRect(1, 1, 7, 7);
  sctx.fillStyle = '#fff2c0';
  sctx.fillRect(2, 2, 5, 5);
  sctx.fillRect(3, 3, 3, 3);

  // Moon: 8×8 pale disc with two crater pixels.
  const [moon, mctx] = makeCanvas(8, 8);
  mctx.fillStyle = '#e8ecf2';
  mctx.fillRect(1, 0, 6, 8);
  mctx.fillRect(0, 1, 8, 6);
  mctx.fillRect(1, 1, 6, 6);
  mctx.fillStyle = '#c9d2dd';
  mctx.fillRect(2, 2, 2, 2);
  mctx.fillRect(5, 4, 1, 1);

  return { post, lamp, sun, moon, trees: [0, 1, 2].map((s) => ({
    day: makeTree(s as 0 | 1 | 2, false),
    night: makeTree(s as 0 | 1 | 2, true),
  })), billboards: buildBillboardSprites() };
}

/** Conifer trees in three sizes; stepped-canopy pixel art. */
function makeTree(size: 0 | 1 | 2, night: boolean): HTMLCanvasElement {
  const dims: [number, number][] = [[8, 10], [12, 16], [16, 22]];
  const [w, h] = dims[size];
  const [c, ctx] = makeCanvas(w, h);
  const canopy = night ? '#1d3a2c' : '#3f7a44';
  const highlight = night ? '#26493a' : '#5f9c59';
  const trunk = night ? '#2e2422' : '#6b4a33';
  const trunkH = Math.max(2, Math.round(h * 0.22));
  const canopyH = h - trunkH;
  ctx.fillStyle = trunk;
  ctx.fillRect(Math.floor(w / 2) - 1, h - trunkH, 2, trunkH);
  ctx.fillStyle = canopy;
  let rowW = 2;
  for (let r = 0; r < canopyH; r++) {
    if (r % 2 === 1) rowW = Math.min(w - 2, rowW + 2);
    ctx.fillRect(Math.floor((w - rowW) / 2), r, rowW, 1);
    if (r % 3 === 1 && rowW >= 4) {
      ctx.fillStyle = highlight;
      ctx.fillRect(Math.floor((w - rowW) / 2) + 1, r, 1, 1);
      ctx.fillStyle = canopy;
    }
  }
  return c;
}

interface BillboardTheme {
  bg: string;
  text: string;
  frame: string;
}

const BILLBOARD_THEMES: readonly BillboardTheme[] = [
  { bg: '#1f6fb2', text: '#eaf6ff', frame: '#d8d3c8' },
  { bg: '#b23a1f', text: '#ffe9c9', frame: '#e8dcc8' },
  { bg: '#2f8f4e', text: '#eaffe9', frame: '#d8d3c8' },
  { bg: '#7a2f8f', text: '#f7e9ff', frame: '#d8d3c8' },
  { bg: '#e8b23a', text: '#3a2a10', frame: '#4a3a20' },
  { bg: '#101418', text: '#ffd27a', frame: '#3a4152' }, // easter-egg theme
];

/** Billboard: framed pixel-text panel on two posts. */
export function makeBillboard(
  lines: readonly string[],
  themeIndex: number,
  night: boolean,
): HTMLCanvasElement {
  const tw = Math.max(...lines.map((l) => textWidth(l)));
  const panelW = tw + 6;
  const panelH = lines.length * 6 + 5;
  const postH = 8;
  const [c, ctx] = makeCanvas(panelW, panelH + postH);
  const theme = BILLBOARD_THEMES[themeIndex % BILLBOARD_THEMES.length];
  const bg = night ? mixColors(theme.bg, '#05070c', 0.6) : theme.bg;
  const frame = night ? mixColors(theme.frame, '#05070c', 0.4) : theme.frame;
  const text = night ? mixColors(theme.text, '#ffd27a', 0.35) : theme.text;
  ctx.fillStyle = frame;
  ctx.fillRect(0, 0, panelW, panelH);
  ctx.fillStyle = bg;
  ctx.fillRect(1, 1, panelW - 2, panelH - 2);
  lines.forEach((line, i) => drawText(ctx, 3, 3 + i * 6, line, text));
  ctx.fillStyle = night ? '#20242c' : '#4a4f5a';
  const postL = Math.floor(panelW * 0.3);
  const postR = panelW - postL - 2;
  ctx.fillRect(postL, panelH, 2, postH);
  ctx.fillRect(postR, panelH, 2, postH);
  return c;
}

/**
 * Build day/night billboard variants. Order matters: generic puns first,
 * then easter eggs — feature variants index into this list.
 */
export function buildBillboardSprites(): { day: HTMLCanvasElement; night: HTMLCanvasElement }[] {
  const all: { lines: [string, string]; theme: number }[] = [
    ...GENERIC_BILLBOARDS.map((lines, i) => ({ lines, theme: i % 5 })),
    ...EGG_BILLBOARDS.map((lines) => ({ lines, theme: 5 })),
  ];
  return all.map((b) => ({
    day: makeBillboard(b.lines, b.theme, false),
    night: makeBillboard(b.lines, b.theme, true),
  }));
}