/**
 * Draws the extension icon (public/icons/icon{16,32,48,128}.png) — no image libraries needed:
 * shapes are rasterised with 4×4 supersampling and written as PNG with node:zlib.
 *
 *   node scripts/make-icons.mjs
 *
 * Design: rounded square in the app's navy blue (the Enable / Send buttons) with a white lens
 * — "API Lens" — and `</>` inside it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const OUT = new URL('../public/icons/', import.meta.url);
const SIZES = [16, 32, 48, 128];
const SS = 4; // supersampling per axis

const TOP = [59, 91, 219]; // #3b5bdb
const BOTTOM = [23, 33, 96]; // #172160
const WHITE = [255, 255, 255];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);

function inRoundRect(x, y, r) {
  const cx = clamp(x, r, 1 - r);
  const cy = clamp(y, r, 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
function distToSegment(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}

/** Colour (RGBA, 0–255) of one point of the icon in unit coordinates. */
function sample(x, y, size) {
  if (!inRoundRect(x, y, 0.22)) return [0, 0, 0, 0];
  let c = mix(TOP, BOTTOM, y);
  const lx = 0.43;
  const ly = 0.43;
  const d = Math.hypot(x - lx, y - ly);
  const ring = size <= 16 ? 0.1 : 0.08; // thicker strokes when small
  const R = 0.25;
  // glass: a light tint inside the ring
  if (d < R - ring) c = mix(c, WHITE, 0.16);
  // ring
  if (d >= R - ring && d <= R) c = WHITE;
  // handle
  if (distToSegment(x, y, 0.6, 0.6, 0.8, 0.8) <= (size <= 16 ? 0.075 : 0.065)) c = WHITE;
  // ‹ › brackets inside the lens (not at 16 px — too small to read)
  if (size > 16) {
    const w = 0.028;
    const brackets = [
      [0.37, 0.375, 0.315, 0.43],
      [0.315, 0.43, 0.37, 0.485],
      [0.49, 0.375, 0.545, 0.43],
      [0.545, 0.43, 0.49, 0.485],
      [0.455, 0.36, 0.405, 0.5], // the / of </>
    ];
    if (brackets.some(([ax, ay, bx, by]) => distToSegment(x, y, ax, ay, bx, by) <= w)) c = WHITE;
  }
  return [...c, 255];
}

function render(size) {
  const px = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let pxx = 0; pxx < size; pxx++) {
      const acc = [0, 0, 0, 0];
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const s = sample((pxx + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, size);
          const a = s[3] / 255;
          acc[0] += s[0] * a;
          acc[1] += s[1] * a;
          acc[2] += s[2] * a;
          acc[3] += a;
        }
      }
      const i = (py * size + pxx) * 4;
      const alpha = acc[3] / (SS * SS);
      px[i] = acc[3] ? Math.round(acc[0] / acc[3]) : 0;
      px[i + 1] = acc[3] ? Math.round(acc[1] / acc[3]) : 0;
      px[i + 2] = acc[3] ? Math.round(acc[2] / acc[3]) : 0;
      px[i + 3] = Math.round(alpha * 255);
    }
  }
  return px;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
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
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT, { recursive: true });
for (const size of SIZES) {
  writeFileSync(new URL(`icon${size}.png`, OUT), png(size, render(size)));
  console.log(`icons/icon${size}.png`);
}
