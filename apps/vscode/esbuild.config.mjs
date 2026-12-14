import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import esbuild from 'esbuild';
import { build as viteBuild } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const distDir = join(here, 'dist');
const require = createRequire(import.meta.url);

// Pure-Node deterministic 128x128 PNG generator for the original Factorio Menu Designer extension icon.
// Rendered at 4x supersampling (512x512) and box-downsampled to 128x128 so zero binary PNG assets live in git.
function renderOriginalExtensionIconPng() {
  const outSize = 128;
  const ss = 4;
  const S = outSize * ss;
  const buf = new Float32Array(S * S * 4);

  const blend = (x, y, r, g, b, a = 1) => {
    if (x < 0 || y < 0 || x >= S || y >= S || a <= 0) return;
    const i = (y * S + x) * 4;
    const da = buf[i + 3];
    const oa = a + da * (1 - a);
    if (oa <= 0) return;
    buf[i] = (r * a + buf[i] * da * (1 - a)) / oa;
    buf[i + 1] = (g * a + buf[i + 1] * da * (1 - a)) / oa;
    buf[i + 2] = (b * a + buf[i + 2] * da * (1 - a)) / oa;
    buf[i + 3] = oa;
  };

  const u = (v) => Math.round(v * ss);

  const fillGradRect = (x0, y0, w, h, topC, botC, alpha = 1) => {
    const ix0 = u(x0), iy0 = u(y0), iw = u(w), ih = u(h);
    for (let y = iy0; y < iy0 + ih; y++) {
      const t = ih > 1 ? (y - iy0) / (ih - 1) : 0;
      const r = topC[0] + (botC[0] - topC[0]) * t;
      const g = topC[1] + (botC[1] - topC[1]) * t;
      const b = topC[2] + (botC[2] - topC[2]) * t;
      for (let x = ix0; x < ix0 + iw; x++) blend(x, y, r, g, b, alpha);
    }
  };

  const fillRect = (x0, y0, w, h, c, alpha = 1) => fillGradRect(x0, y0, w, h, c, c, alpha);

  const drawBevelPanel = (x0, y0, w, h, opts) => {
    const {
      top,
      bot,
      light,
      dark,
      ink = [14, 14, 16],
      bevel = 1.5,
      border = 1.5,
      inset = false,
    } = opts;
    if (border > 0) fillRect(x0, y0, w, h, ink);
    const bx = x0 + border;
    const by = y0 + border;
    const bw = w - border * 2;
    const bh = h - border * 2;
    fillGradRect(bx, by, bw, bh, top, bot);
    const tl = inset ? dark : light;
    const br = inset ? light : dark;
    fillRect(bx, by, bw, bevel, tl);
    fillRect(bx, by, bevel, bh, tl);
    fillRect(bx, by + bh - bevel, bw, bevel, br);
    fillRect(bx + bw - bevel, by, bevel, bh, br);
  };

  const drawGear = (cx, cy, outerR, innerR, holeR, teeth, fillC, shadeC, rimC) => {
    const scx = cx * ss, scy = cy * ss;
    const rOut = outerR * ss, rIn = innerR * ss, rHole = holeR * ss;
    const pad = Math.ceil(rOut + ss * 3);
    const x0 = Math.max(0, Math.floor(scx - pad));
    const x1 = Math.min(S - 1, Math.ceil(scx + pad));
    const y0 = Math.max(0, Math.floor(scy - pad));
    const y1 = Math.min(S - 1, Math.ceil(scy + pad));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - scx;
        const dy = y - scy;
        const dist = Math.hypot(dx, dy);
        if (dist > rOut + ss * 2) continue;
        const ang = Math.atan2(dy, dx);
        const wave = Math.cos(ang * teeth);
        const toothFactor = Math.max(0, Math.min(1, (wave + 0.18) * 3.2));
        const rEdge = rIn + (rOut - rIn) * toothFactor;
        const insideOuter = dist <= rEdge;
        const outsideHole = dist >= rHole;
        const inOutline = dist <= rEdge + ss * 1.1 && dist >= Math.max(0, rHole - ss * 0.9);
        if (insideOuter && outsideHole) {
          const t = Math.max(0, Math.min(1, (dy / rOut + 1) * 0.5));
          const r = fillC[0] + (shadeC[0] - fillC[0]) * t;
          const g = fillC[1] + (shadeC[1] - fillC[1]) * t;
          const b = fillC[2] + (shadeC[2] - fillC[2]) * t;
          blend(x, y, r, g, b, 1);
        } else if (inOutline) {
          blend(x, y, rimC[0], rimC[1], rimC[2], 0.95);
        }
      }
    }
  };

  // Soft outer drop shadow
  for (let y = u(8); y < u(125); y++) {
    for (let x = u(8); x < u(125); x++) {
      const dx = Math.max(0, u(10) - x, x - u(118));
      const dy = Math.max(0, u(10) - y, y - u(120));
      const d = Math.hypot(dx, dy);
      if (d < 6 * ss) {
        blend(x, y, 0, 0, 0, Math.max(0, 1 - d / (6 * ss)) * 0.45);
      }
    }
  }

  // 1. Main gunmetal window frame with crisp industrial bevels
  drawBevelPanel(6, 6, 116, 116, {
    top: [64, 63, 68],
    bot: [46, 45, 50],
    light: [104, 102, 110],
    dark: [24, 24, 27],
    ink: [12, 12, 14],
    border: 2,
    bevel: 2.3,
  });

  // 2. Dark gunmetal header bar: warm cream title + recessed vertical drag-grip grooves + close button
  fillRect(14, 15, 30, 8, [255, 224, 172]);
  fillRect(14, 21, 30, 2, [204, 166, 112]);

  for (let gx = 50; gx <= 94; gx += 4.5) {
    fillRect(gx, 14, 2, 11, [24, 23, 26]);
    fillRect(gx + 2, 14, 1.2, 11, [82, 81, 87]);
  }

  drawBevelPanel(101, 13, 14, 14, {
    top: [114, 112, 118],
    bot: [78, 77, 82],
    light: [152, 150, 158],
    dark: [42, 41, 45],
    ink: [16, 16, 18],
    border: 1.2,
    bevel: 1.4,
  });
  for (let t = -3.2; t <= 3.2; t += 0.25) {
    fillRect(108 + t - 0.8, 20 + t - 0.8, 1.7, 1.7, [24, 24, 27]);
    fillRect(108 + t - 0.8, 20 - t - 0.8, 1.7, 1.7, [24, 24, 27]);
  }

  // 3. Recessed inside deep frame
  drawBevelPanel(13, 32, 102, 82, {
    top: [26, 25, 29],
    bot: [20, 20, 23],
    light: [70, 69, 76],
    dark: [10, 10, 12],
    ink: [12, 12, 14],
    border: 1.5,
    bevel: 2.0,
    inset: true,
  });

  // 4. Top-left: selected amber slot with anti-aliased 8-tooth industrial gear
  drawBevelPanel(20, 39, 36, 34, {
    top: [244, 168, 52],
    bot: [202, 120, 22],
    light: [255, 214, 124],
    dark: [128, 72, 12],
    ink: [14, 14, 16],
    border: 1.5,
    bevel: 2.0,
  });
  fillGradRect(24, 43, 28, 26, [84, 58, 26], [56, 38, 16]);
  drawGear(38, 56, 10.8, 7.6, 3.4, 8, [255, 218, 130], [218, 146, 38], [32, 22, 10]);

  // 5. Bottom-left: blueprint-blue designer slot with crisp white wireframe grid
  drawBevelPanel(20, 77, 36, 30, {
    top: [76, 75, 80],
    bot: [56, 55, 60],
    light: [104, 102, 108],
    dark: [32, 31, 35],
    ink: [14, 14, 16],
    border: 1.5,
    bevel: 1.8,
  });
  fillGradRect(24, 81, 28, 22, [58, 122, 186], [38, 86, 142]);
  // Crisp white blueprint layout wireframe inside
  fillRect(27, 84, 22, 1.8, [224, 240, 255]);
  fillRect(27, 84, 1.8, 16, [224, 240, 255]);
  fillRect(47.2, 84, 1.8, 16, [224, 240, 255]);
  fillRect(27, 98.2, 22, 1.8, [224, 240, 255]);
  fillRect(27, 90.5, 22, 1.5, [186, 220, 252]);
  fillRect(36, 90.5, 1.5, 9, [186, 220, 252]);

  // 6. Right column: cream heading bar, caption bar, green progress bar, and green Confirm button
  fillRect(62, 41, 46, 6.5, [255, 228, 182]);
  fillRect(62, 46, 46, 1.5, [196, 162, 110]);
  fillRect(62, 52, 32, 4.5, [152, 148, 142]);

  drawBevelPanel(62, 63, 46, 13, {
    top: [16, 16, 18],
    bot: [22, 22, 25],
    light: [58, 57, 62],
    dark: [8, 8, 10],
    ink: [10, 10, 12],
    border: 1.2,
    bevel: 1.4,
    inset: true,
  });
  fillGradRect(65, 66, 31, 7, [132, 220, 96], [68, 158, 48]);
  fillRect(65, 66, 31, 2, [176, 242, 146]);

  drawBevelPanel(62, 82, 46, 25, {
    top: [104, 194, 72],
    bot: [62, 138, 42],
    light: [162, 234, 132],
    dark: [36, 92, 24],
    ink: [12, 14, 12],
    border: 1.6,
    bevel: 2.2,
  });
  for (let t = 0; t <= 1; t += 0.03) {
    const x1 = 77.5 + t * 5.2;
    const y1 = 94.2 + t * 5.2;
    fillRect(x1 - 1.3, y1 - 1.3, 2.8, 2.8, [20, 42, 16]);
  }
  for (let t = 0; t <= 1; t += 0.02) {
    const x2 = 82.7 + t * 10.8;
    const y2 = 99.4 - t * 10.8;
    fillRect(x2 - 1.3, y2 - 1.3, 2.8, 2.8, [20, 42, 16]);
  }

  // 4x4 box downsample to 128x128 RGBA8
  const rgba = new Uint8Array(outSize * outSize * 4);
  const inv = 1 / (ss * ss);
  for (let y = 0; y < outSize; y++) {
    for (let x = 0; x < outSize; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const idx = ((y * ss + sy) * S + (x * ss + sx)) * 4;
          const pa = buf[idx + 3];
          r += buf[idx] * pa;
          g += buf[idx + 1] * pa;
          b += buf[idx + 2] * pa;
          a += pa;
        }
      }
      const outIdx = (y * outSize + x) * 4;
      const fa = a * inv;
      if (fa > 0.001) {
        rgba[outIdx] = Math.min(255, Math.round(r / a));
        rgba[outIdx + 1] = Math.min(255, Math.round(g / a));
        rgba[outIdx + 2] = Math.min(255, Math.round(b / a));
        rgba[outIdx + 3] = Math.min(255, Math.round(fa * 255));
      }
    }
  }

  const size = outSize;
  const raw = new Uint8Array(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    raw.set(rgba.subarray(y * size * 4, (y + 1) * size * 4), rowStart + 1);
  }
  const idat = deflateSync(raw, { level: 9 });

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const typeBytes = Buffer.from(type, 'ascii');
    const body = Buffer.concat([typeBytes, data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([len, body, crc]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

rmSync(distDir, { recursive: true, force: true });
mkdirSync(join(distDir, 'kit-cli'), { recursive: true });
mkdirSync(join(distDir, 'webview'), { recursive: true });

// 1. Bundle VS Code Extension Host entrypoint as CJS targeting Node.
await esbuild.build({
  entryPoints: [join(here, 'ext/src/extension.ts')],
  outfile: join(distDir, 'extension.cjs'),
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['vscode'],
  sourcemap: true,
  logLevel: 'info',
});

// 2. Bundle @echochamber/factorio-menu-designer-kit CLI as isolated ESM (preserves import.meta.url for codeHash()).
const kitBinEntry = resolve(here, '../../packages/kit/dist/bin.js');
if (!existsSync(kitBinEntry)) {
  throw new Error(`Missing built kit CLI at ${kitBinEntry}. Build @echochamber/factorio-menu-designer-kit first.`);
}
await esbuild.build({
  entryPoints: [kitBinEntry],
  outfile: join(distDir, 'kit-cli/bin.js'),
  bundle: true,
  minify: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  banner: {
    js: "import { createRequire as __fuiCreateRequire } from 'node:module'; const require = __fuiCreateRequire(import.meta.url);",
  },
  sourcemap: false,
  logLevel: 'info',
});
writeFileSync(join(distDir, 'kit-cli/package.json'), '{\n  "type": "module"\n}\n', 'utf8');

// 3. Bundle Companion Webview via Vite (single iife JS + CSS).
await viteBuild({
  configFile: join(here, 'webview/vite.config.ts'),
});

// 4. Copy wasmoon Lua 5.4 WASM runtime after Vite build (fresh mtime via read/write).
const wasmSrc = require.resolve('wasmoon/dist/glue.wasm');
writeFileSync(join(distDir, 'webview/glue.wasm'), readFileSync(wasmSrc));

// 5. Generate original 128x128 Marketplace icon into dist/icon.png (zero binary assets tracked in git).
writeFileSync(join(distDir, 'icon.png'), renderOriginalExtensionIconPng());
