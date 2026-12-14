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
// Generated at build time into dist/icon.png so zero binary PNG assets live in git.
function renderOriginalExtensionIconPng() {
  const size = 128;
  const rgba = new Uint8Array(size * size * 4);

  const setPx = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
    rgba[i + 3] = a;
  };

  const fillRect = (x0, y0, w, h, c) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) setPx(x, y, c[0], c[1], c[2], 255);
    }
  };

  const fillRoundRect = (x0, y0, w, h, radius, c) => {
    const r2 = radius * radius;
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        const dx = x < x0 + radius ? x0 + radius - 1 - x : x >= x0 + w - radius ? x - (x0 + w - radius) : 0;
        const dy = y < y0 + radius ? y0 + radius - 1 - y : y >= y0 + h - radius ? y - (y0 + h - radius) : 0;
        if (dx * dx + dy * dy <= r2) setPx(x, y, c[0], c[1], c[2], 255);
      }
    }
  };

  const strokeBevel = (x0, y0, w, h, light, dark, thickness = 2) => {
    fillRect(x0, y0, w, thickness, light);
    fillRect(x0, y0, thickness, h, light);
    fillRect(x0, y0 + h - thickness, w, thickness, dark);
    fillRect(x0 + w - thickness, y0, thickness, h, dark);
  };

  // Outer industrial dark badge with crisp beveled window frame
  fillRoundRect(4, 4, 120, 120, 16, [20, 20, 23]);
  fillRoundRect(8, 8, 112, 112, 12, [49, 48, 50]);
  fillRoundRect(10, 10, 108, 108, 10, [42, 41, 44]);

  // Warm amber window title bar + industrial grip grooves on the right
  fillRect(14, 15, 100, 20, [226, 146, 36]);
  fillRect(14, 15, 100, 3, [247, 188, 92]);
  fillRect(14, 33, 100, 2, [156, 94, 18]);
  fillRect(20, 22, 38, 6, [36, 26, 12]);
  for (let gx = 68; gx <= 106; gx += 6) {
    fillRect(gx, 20, 2, 10, [148, 88, 16]);
    fillRect(gx + 2, 20, 1, 10, [244, 178, 76]);
  }

  // Inner recessed deep frame
  fillRect(14, 41, 100, 72, [25, 25, 28]);
  strokeBevel(14, 41, 100, 72, [15, 15, 17], [66, 65, 70], 2);

  // Left column: 2 crisp icon slot buttons (top amber-selected, bottom slate)
  fillRect(22, 49, 26, 26, [104, 79, 44]);
  strokeBevel(22, 49, 26, 26, [238, 166, 54], [238, 166, 54], 2);
  fillRect(28, 55, 14, 14, [246, 194, 96]);
  fillRect(32, 59, 6, 6, [44, 36, 20]);

  fillRect(22, 81, 26, 24, [58, 57, 61]);
  strokeBevel(22, 81, 26, 24, [82, 81, 86], [28, 28, 31], 2);
  fillRect(29, 88, 12, 10, [142, 140, 148]);

  // Right column: label lines, progress bar, and green confirm button
  fillRect(56, 50, 50, 5, [242, 220, 184]);
  fillRect(56, 60, 34, 4, [156, 150, 142]);

  fillRect(56, 70, 50, 10, [16, 16, 18]);
  strokeBevel(56, 70, 50, 10, [10, 10, 12], [58, 58, 64], 1);
  fillRect(58, 72, 34, 6, [92, 188, 68]);
  fillRect(58, 72, 34, 2, [142, 224, 118]);

  fillRect(56, 87, 50, 18, [82, 168, 60]);
  strokeBevel(56, 87, 50, 18, [138, 214, 114], [46, 104, 34], 2);
  fillRect(68, 94, 26, 4, [20, 36, 16]);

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
