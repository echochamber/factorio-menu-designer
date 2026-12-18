import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  base: './',
  build: {
    outDir: resolve(here, '../dist/webview'),
    emptyOutDir: true,
    cssCodeSplit: false,
    sourcemap: false,
    assetsInlineLimit: 0,
    rollupOptions: {
      input: resolve(here, 'src/main.ts'),
      output: {
        format: 'es',
        inlineDynamicImports: true,
        entryFileNames: 'webview.js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: (assetInfo) => {
          const isCss = assetInfo.name?.endsWith('.css') || assetInfo.names?.some((n) => n.endsWith('.css'));
          return isCss ? 'webview.css' : '[name][extname]';
        },
      },
    },
  },
});
