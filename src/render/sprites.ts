/**
 * Procedural pixel-art roadside sprites. Each sprite is drawn once into a
 * small offscreen canvas and blitted with nearest-neighbour scaling, so
 * edges stay crisp at every depth (spec §9).
 */

export interface SpriteSet {
  post: HTMLCanvasElement;
  lamp: HTMLCanvasElement;
  sun: HTMLCanvasElement;
  moon: HTMLCanvasElement;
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

  return { post, lamp, sun, moon };
}