/**
 * PWA icon generator (backlog #9): draws the 32×32 pixel-art brand glyph
 * (sky, city silhouette, road with centre dashes) and scales it to 192 and
 * 512 with nearest-neighbour blocks, encoding PNG by hand with node:zlib —
 * no image dependencies in a zero-dep project.
 *
 * Usage: node scripts/make-icons.mjs
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'icons');

// ---- 32×32 brand glyph ---------------------------------------------------
const SKY_A = [127, 182, 217];
const SKY_B = [156, 207, 228];
const CITY = [43, 53, 70];
const GROUND = [94, 156, 89];
const ROAD = [58, 65, 82];
const DASH = [232, 184, 58];

function pixel(x, y) {
  if (y < 12) return y < 6 ? SKY_A : SKY_B;
  if (y < 16) return (x * 7) % 5 < 3 ? CITY : SKY_B;
  // Ground + road trapezoid.
  const half = 2 + (y - 16) * 0.85;
  const dx = Math.abs(x - 15.5);
  if (dx < half) {
    if (dx < 1 && y % 4 < 2) return DASH;
    return ROAD;
  }
  return GROUND;
}

// ---- minimal PNG encoder --------------------------------------------------
const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(size, scale) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const row = y * (1 + size * 4);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(Math.floor(x / scale), Math.floor(y / scale));
      const o = row + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'icon-192.png'), png(192, 6));
writeFileSync(join(OUT, 'icon-512.png'), png(512, 16));
console.log('wrote public/icons/icon-192.png and icon-512.png');
