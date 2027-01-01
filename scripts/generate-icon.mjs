// Generates a crisp 512x512 PNG Lifeboard app icon (build/icon.png) using pure Node zlib (zero extra deps)
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(__dirname, '..', 'build', 'icon.png');
mkdirSync(dirname(outPath), { recursive: true });

const W = 512;
const H = 512;
const raw = Buffer.alloc((W * 4 + 1) * H);

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return out + inside - r;
}

for (let y = 0; y < H; y++) {
  const rowStart = y * (W * 4 + 1);
  raw[rowStart] = 0; // filter type None
  for (let x = 0; x < W; x++) {
    const idx = rowStart + 1 + x * 4;

    // Outer rounded squircle badge
    const dOuter = roundedRectSdf(x + 0.5, y + 0.5, 256, 256, 224, 224, 92);
    const alphaOuter = clamp(0.5 - dOuter, 0, 1);
    if (alphaOuter <= 0) {
      raw[idx] = 0;
      raw[idx + 1] = 0;
      raw[idx + 2] = 0;
      raw[idx + 3] = 0;
      continue;
    }

    // Diagonal Indigo -> Cyan gradient background
    const t = clamp((x * 0.65 + y * 0.35) / 512, 0, 1);
    let r = mix(99, 34, t);   // #6366f1 -> #22d3ee
    let g = mix(102, 211, t);
    let b = mix(241, 238, t);

    // Subtle dark glass inner depth
    const dInner = roundedRectSdf(x + 0.5, y + 0.5, 256, 256, 200, 200, 76);
    const innerMask = clamp(0.5 - dInner, 0, 1);
    r = mix(r, mix(15, 30, t), innerMask * 0.72);
    g = mix(g, mix(21, 41, t), innerMask * 0.72);
    b = mix(b, mix(42, 68, t), innerMask * 0.72);

    // 4 Bento tiles inside icon (clean dashboard glyph)
    const tile1 = roundedRectSdf(x + 0.5, y + 0.5, 178, 176, 62, 60, 22);
    const tile2 = roundedRectSdf(x + 0.5, y + 0.5, 334, 152, 62, 36, 18);
    const tile3 = roundedRectSdf(x + 0.5, y + 0.5, 178, 334, 62, 62, 22);
    const tile4 = roundedRectSdf(x + 0.5, y + 0.5, 334, 310, 62, 86, 22);

    const m1 = clamp(0.5 - tile1, 0, 1);
    const m2 = clamp(0.5 - tile2, 0, 1);
    const m3 = clamp(0.5 - tile3, 0, 1);
    const m4 = clamp(0.5 - tile4, 0, 1);

    // Accent tile (top-left)
    r = mix(r, 129, m1 * 0.95);
    g = mix(g, 140, m1 * 0.95);
    b = mix(b, 248, m1 * 0.95);

    // Cyan highlight tile (top-right)
    r = mix(r, 56, m2 * 0.95);
    g = mix(g, 189, m2 * 0.95);
    b = mix(b, 248, m2 * 0.95);

    // Frosted white tiles (bottom)
    r = mix(r, 241, m3 * 0.86);
    g = mix(g, 245, m3 * 0.86);
    b = mix(b, 249, m3 * 0.86);

    r = mix(r, 226, m4 * 0.92);
    g = mix(g, 232, m4 * 0.92);
    b = mix(b, 240, m4 * 0.92);

    raw[idx] = Math.round(clamp(r, 0, 255));
    raw[idx + 1] = Math.round(clamp(g, 0, 255));
    raw[idx + 2] = Math.round(clamp(b, 0, 255));
    raw[idx + 3] = Math.round(alphaOuter * 255);
  }
}

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
ihdr[10] = 0;
ihdr[11] = 0;
ihdr[12] = 0;

const idat = deflateSync(raw, { level: 9 });
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', idat),
  chunk('IEND', Buffer.alloc(0)),
]);

writeFileSync(outPath, png);
console.log(`Generated ${outPath} (${png.length} bytes)`);
