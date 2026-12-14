// A small PNG reader and writer on node:zlib, enough for the game's GUI sheets and icons: 8-bit greyscale, RGB,
// palette, grey with alpha and RGBA, plus 1, 2 and 4-bit palettes and greys. No interlacing. The writer always writes
// 8-bit RGBA with a fixed filter choice and compression level, so the same pixels give the same bytes.
import { deflateSync, inflateSync } from 'node:zlib';

/** Straight (not premultiplied) RGBA, 4 bytes a pixel, rows top to bottom. */
export interface Rgba {
  width: number;
  height: number;
  data: Uint8Array;
}

const SIGNATURE = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function blank(width: number, height: number): Rgba {
  return { width, height, data: new Uint8Array(width * height * 4) };
}

export function decodePng(bytes: Uint8Array): Rgba {
  for (let i = 0; i < 8; i++) if (bytes[i] !== SIGNATURE[i]) throw new Error('not a PNG file');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colour = 0;
  let palette: Uint8Array | undefined;
  let alphas: Uint8Array | undefined;
  const idat: Uint8Array[] = [];
  while (pos < bytes.length) {
    const len = view.getUint32(pos);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const body = bytes.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      const head = new DataView(body.buffer, body.byteOffset, body.byteLength);
      width = head.getUint32(0);
      height = head.getUint32(4);
      depth = body[8]!;
      colour = body[9]!;
      if (body[12] !== 0) throw new Error('interlaced PNGs are not supported');
    } else if (type === 'PLTE') palette = body;
    else if (type === 'tRNS') alphas = body;
    else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
  }
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colour];
  if (!channels) throw new Error(`PNG colour type ${colour} is not supported`);
  if (depth !== 8 && !(depth < 8 && (colour === 0 || colour === 3))) throw new Error(`PNG bit depth ${depth} is not supported`);
  const raw = inflateSync(Buffer.concat(idat));
  const bpp = Math.max(1, (channels * depth) / 8);
  const stride = Math.ceil((width * channels * depth) / 8);
  const rows = new Uint8Array(stride * height);
  let prev: Uint8Array = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const out = rows.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[x - bpp]! : 0;
      const b = prev[x]!;
      const c = x >= bpp ? prev[x - bpp]! : 0;
      const v = line[x]!;
      out[x] = (filter === 0 ? v : filter === 1 ? v + a : filter === 2 ? v + b : filter === 3 ? v + ((a + b) >> 1) : v + paeth(a, b, c)) & 255;
    }
    prev = out;
  }
  const img = blank(width, height);
  const max = (1 << depth) - 1;
  for (let y = 0; y < height; y++) {
    const row = rows.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      let r: number, g: number, b: number, a = 255;
      if (depth < 8) {
        const bit = x * depth;
        const s = (row[bit >> 3]! >> (8 - depth - (bit & 7))) & max;
        if (colour === 3) {
          r = palette![s * 3]!; g = palette![s * 3 + 1]!; b = palette![s * 3 + 2]!;
          a = alphas && s < alphas.length ? alphas[s]! : 255;
        } else r = g = b = Math.round((s * 255) / max);
      } else if (colour === 0) r = g = b = row[x]!;
      else if (colour === 2) { r = row[x * 3]!; g = row[x * 3 + 1]!; b = row[x * 3 + 2]!; }
      else if (colour === 3) {
        const s = row[x]!;
        r = palette![s * 3]!; g = palette![s * 3 + 1]!; b = palette![s * 3 + 2]!;
        a = alphas && s < alphas.length ? alphas[s]! : 255;
      } else if (colour === 4) { r = g = b = row[x * 2]!; a = row[x * 2 + 1]!; }
      else { r = row[x * 4]!; g = row[x * 4 + 1]!; b = row[x * 4 + 2]!; a = row[x * 4 + 3]!; }
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = a;
    }
  }
  return img;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function encodePng(img: Rgba): Uint8Array {
  const stride = img.width * 4;
  const raw = new Uint8Array((stride + 1) * img.height);
  let prev: Uint8Array = new Uint8Array(stride);
  const trial = new Uint8Array(stride);
  for (let y = 0; y < img.height; y++) {
    const line = img.data.subarray(y * stride, (y + 1) * stride);
    // Each row takes the filter whose output has the smallest sum of absolute values (the libpng heuristic).
    let best = 0;
    let bestScore = Infinity;
    for (let f = 0; f < 5; f++) {
      let score = 0;
      for (let x = 0; x < stride; x++) {
        const a = x >= 4 ? line[x - 4]! : 0;
        const b = prev[x]!;
        const c = x >= 4 ? prev[x - 4]! : 0;
        const v = line[x]!;
        const o = (f === 0 ? v : f === 1 ? v - a : f === 2 ? v - b : f === 3 ? v - ((a + b) >> 1) : v - paeth(a, b, c)) & 255;
        score += o < 128 ? o : 256 - o;
      }
      if (score < bestScore) { bestScore = score; best = f; }
    }
    raw[y * (stride + 1)] = best;
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? line[x - 4]! : 0;
      const b = prev[x]!;
      const c = x >= 4 ? prev[x - 4]! : 0;
      const v = line[x]!;
      trial[x] = (best === 0 ? v : best === 1 ? v - a : best === 2 ? v - b : best === 3 ? v - ((a + b) >> 1) : v - paeth(a, b, c)) & 255;
    }
    raw.set(trial, y * (stride + 1) + 1);
    prev = line;
  }
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, img.width);
  hv.setUint32(4, img.height);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([SIGNATURE, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array(0))]);
}

function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  v.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Copies a `w` by `h` rectangle of `src` at (sx, sy) onto `dst` at (dx, dy); pixels outside `src` stay clear. */
export function copyRect(src: Rgba, sx: number, sy: number, w: number, h: number, dst: Rgba, dx: number, dy: number): void {
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ix = sx + x;
      const iy = sy + y;
      const ox = dx + x;
      const oy = dy + y;
      if (ox < 0 || oy < 0 || ox >= dst.width || oy >= dst.height) continue;
      const o = (oy * dst.width + ox) * 4;
      if (ix < 0 || iy < 0 || ix >= src.width || iy >= src.height) continue;
      const i = (iy * src.width + ix) * 4;
      dst.data[o] = src.data[i]!; dst.data[o + 1] = src.data[i + 1]!; dst.data[o + 2] = src.data[i + 2]!; dst.data[o + 3] = src.data[i + 3]!;
    }
  }
}

/** Multiplies every pixel by `tint` (0 to 1 a channel), as the game tints a sprite. */
export function tintImage(img: Rgba, tint: [number, number, number, number]): void {
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = Math.round(d[i]! * tint[0]);
    d[i + 1] = Math.round(d[i + 1]! * tint[1]);
    d[i + 2] = Math.round(d[i + 2]! * tint[2]);
    d[i + 3] = Math.round(d[i + 3]! * tint[3]);
  }
}

/** Draws `top` over `bottom` (same size), source-over. */
export function over(bottom: Rgba, top: Rgba): void {
  const b = bottom.data;
  const t = top.data;
  for (let i = 0; i < b.length; i += 4) {
    const ta = t[i + 3]! / 255;
    const ba = b[i + 3]! / 255;
    const a = ta + ba * (1 - ta);
    if (a === 0) { b[i] = b[i + 1] = b[i + 2] = b[i + 3] = 0; continue; }
    for (let c = 0; c < 3; c++) b[i + c] = Math.round((t[i + c]! * ta + b[i + c]! * ba * (1 - ta)) / a);
    b[i + 3] = Math.round(a * 255);
  }
}

/** A box-filtered copy at `w` by `h` (for icons whose size is not the pack's). */
export function resize(img: Rgba, w: number, h: number): Rgba {
  if (img.width === w && img.height === h) return img;
  const out = blank(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor((x * img.width) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((x + 1) * img.width) / w));
      const y0 = Math.floor((y * img.height) / h);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * img.height) / h));
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * img.width + xx) * 4;
          const pa = img.data[i + 3]!;
          r += img.data[i]! * pa; g += img.data[i + 1]! * pa; b += img.data[i + 2]! * pa; a += pa; n++;
        }
      }
      const o = (y * w + x) * 4;
      if (a > 0) { out.data[o] = Math.round(r / a); out.data[o + 1] = Math.round(g / a); out.data[o + 2] = Math.round(b / a); }
      out.data[o + 3] = Math.round(a / n);
    }
  }
  return out;
}
