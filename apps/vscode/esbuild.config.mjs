import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import { build as viteBuild } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));
const distDir = join(here, 'dist');
const require = createRequire(import.meta.url);

rmSync(distDir, { recursive: true, force: true });
mkdirSync(join(distDir, 'kit-cli'), { recursive: true });
mkdirSync(join(distDir, 'webview'), { recursive: true });

// 1. Bundle VS Code Extension Host entrypoint as CJS targeting Node.
await esbuild.build({
  entryPoints: [join(here, 'ext/src/extension.ts')],
  outfile: join(distDir, 'extension.cjs'),
  bundle: true,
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
