// Counterfactual unit tests proving static guardrails reject layer inversions, cycles, env leaks, and game assets.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { findAssetViolations } from './asset-guard.mjs';
import { analyzeGraph, classifyZone, isAllowedEdge, scanSpecifiers, validateArchitecture, ZONES } from './code-health.mjs';
import { checkEnvPurityFiles } from './env-purity.mjs';
import { checkReadmeSync, renderNoslopReadme } from './readme-sync.mjs';

test('architecture DAG is closed, acyclic, and classifies workspace zones fail-closed', () => {
  assert.deepEqual(validateArchitecture(ZONES), []);
  assert.deepEqual(classifyZone('packages/designer/src/types.ts'), { zone: 'packages/designer' });
  assert.deepEqual(classifyZone('packages/editor-core/src/protocol.ts'), { zone: 'packages/editor-core' });
  assert.deepEqual(classifyZone('packages/workbench-ui/src/pickers.ts'), { zone: 'packages/workbench-ui' });
  assert.deepEqual(classifyZone('apps/playground/src/main.ts'), { zone: 'apps/playground' });
  assert.deepEqual(classifyZone('apps/vscode/ext/src/extension.ts'), { zone: 'apps/vscode/ext' });
  assert.deepEqual(classifyZone('apps/vscode/webview/src/main.ts'), { zone: 'apps/vscode/webview' });
  assert.equal(classifyZone('packages/unknown-pkg/src/a.ts'), null);
  assert.equal(classifyZone('apps/vscode/loose.ts'), null);

  assert.equal(isAllowedEdge('packages/kit/src/normalise.ts', 'packages/designer/src/style-types.ts'), true);
  assert.equal(isAllowedEdge('packages/designer/src/validate.ts', 'packages/kit/src/style-types.ts'), false);
  assert.equal(isAllowedEdge('apps/vscode/ext/src/ext.ts', 'packages/workbench-ui/src/index.ts'), false);
  assert.equal(isAllowedEdge('apps/vscode/webview/src/app.ts', 'apps/vscode/ext/src/ext.ts'), false);
  assert.equal(isAllowedEdge('packages/editor-core/src/a.ts', 'packages/workbench-ui/src/b.ts'), false);
});

test('scanSpecifiers separates runtime and static-only imports while ignoring comments, regexes, and templates', () => {
  const src = `
    // import { bad } from '@factorio-menu-designer/workbench-ui';
    /* require('../secret'); */
    const re = /import foo from 'bad'/;
    const tmpl = \`example:
      import x from 'not-real'
    \`;
    import type { AssetProvider } from '@factorio-menu-designer/workbench-ui';
    import { parseBlueprint } from '@echochamber/factorio-menu-designer';
    export { compute } from './helper.js';
  `;
  const scanned = scanSpecifiers(src);
  assert.deepEqual(scanned.runtime.sort(), ['./helper.js', '@echochamber/factorio-menu-designer']);
  assert.deepEqual(scanned.staticOnly, ['@factorio-menu-designer/workbench-ui']);
});

test('analyzeGraph rejects upward imports (including type-only), cycles, and private deps in publishable manifests', () => {
  const res = analyzeGraph(
    {
      'packages/designer/src/a.ts': `
        import type { WorkbenchHostBridge } from '@factorio-menu-designer/editor-core';
        import './b.js';
        export type A = WorkbenchHostBridge;
      `,
      'packages/designer/src/b.ts': `
        import './a.js';
        export const b = 1;
      `,
      'packages/editor-core/src/index.ts': `export interface WorkbenchHostBridge { revealLine(l: number): void }`,
    },
    {
      workspaceDirs: ['packages/designer', 'packages/editor-core'],
      manifests: {
        '.': { name: 'root', private: true },
        'packages/designer': {
          name: '@echochamber/factorio-menu-designer',
          dependencies: { '@factorio-menu-designer/editor-core': 'workspace:*' },
        },
        'packages/editor-core': {
          name: '@factorio-menu-designer/editor-core',
          private: true,
        },
      },
    },
  );

  assert.equal(res.ok, false);
  assert.ok(res.layerViolations.includes('packages/designer/src/a.ts -> packages/editor-core/src/index.ts'));
  assert.deepEqual(res.cycles, [['packages/designer/src/a.ts', 'packages/designer/src/b.ts']]);
  assert.ok(res.manifestViolations.some((m) => m.includes('packages/designer/package.json')));
});

test('env-purity blocks DOM, Node, CodeMirror, localStorage, indexedDB, and ?url in restricted zones', () => {
  const res = checkEnvPurityFiles({
    'packages/designer/src/bad.ts': `export const x = window.location.href;`,
    'packages/editor-core/src/bad.ts': `import { readFileSync } from 'node:fs'; export const f = readFileSync;`,
    'packages/workbench-ui/src/bad.ts': `
      import '@codemirror/view';
      import wasmUrl from 'wasmoon/dist/glue.wasm?url';
      export function save() { localStorage.setItem('a', 'b'); return wasmUrl; }
    `,
    'packages/kit/src/bad.ts': `export const el = document.createElement('div');`,
    // String mentions and property names on unrelated objects must NOT falsely trigger:
    'packages/editor-core/src/clean.ts': `export const desc = "localStorage window process document"; export const opts = { window: true };`,
  });

  assert.equal(res.ok, false);
  assert.ok(res.violations.some((v) => v.includes('packages/designer/src/bad.ts') && v.includes('"window"')));
  assert.ok(res.violations.some((v) => v.includes('packages/editor-core/src/bad.ts') && v.includes('node:fs')));
  assert.ok(res.violations.some((v) => v.includes('packages/workbench-ui/src/bad.ts') && v.includes('@codemirror/view')));
  assert.ok(res.violations.some((v) => v.includes('packages/workbench-ui/src/bad.ts') && v.includes('?url')));
  assert.ok(res.violations.some((v) => v.includes('packages/workbench-ui/src/bad.ts') && v.includes('"localStorage"')));
  assert.ok(res.violations.some((v) => v.includes('packages/kit/src/bad.ts') && v.includes('"document"')));
  assert.equal(res.violations.some((v) => v.includes('packages/editor-core/src/clean.ts')), false);
});

test('asset-guard blocks Factorio artwork and generated kit outputs while ignoring node_modules/dist', () => {
  const bad = findAssetViolations([
    'packages/designer/src/index.ts',
    'examples/out/pack.json',
    'apps/playground/icons/item/iron-plate.png',
    'docs/kit.css',
    'apps/playground/dist/assets/glue.wasm',
    'node_modules/some-pkg/logo.png',
  ]);
  assert.deepEqual(bad, [
    'apps/playground/icons/item/iron-plate.png',
    'docs/kit.css',
    'examples/out/pack.json',
  ]);
});

test('VS Code ext and webview zones enforce bidirectional isolation and runtime purity', () => {
  const purity = checkEnvPurityFiles({
    'apps/vscode/ext/src/bad.ts': `import w from 'wasmoon/dist/glue.wasm?url'; export const x = document.body ? w : null;`,
    'apps/vscode/webview/src/bad.ts': `
      import * as vscode from 'vscode';
      import { join } from 'node:path';
      import wasmUrl from 'wasmoon/dist/glue.wasm?url';
      export function run() { localStorage.setItem('a', 'b'); return { vscode, join, wasmUrl }; }
    `,
    'apps/vscode/ext/src/clean.ts': `import * as vscode from 'vscode'; import { join } from 'node:path'; export { vscode, join };`,
  });

  assert.equal(purity.ok, false);
  assert.ok(purity.violations.some((v) => v.includes('apps/vscode/ext/src/bad.ts') && v.includes('"document"')));
  assert.ok(purity.violations.some((v) => v.includes('apps/vscode/ext/src/bad.ts') && v.includes('?url')));
  assert.ok(purity.violations.some((v) => v.includes('apps/vscode/webview/src/bad.ts') && v.includes('"vscode"')));
  assert.ok(purity.violations.some((v) => v.includes('apps/vscode/webview/src/bad.ts') && v.includes('node:path')));
  assert.ok(purity.violations.some((v) => v.includes('apps/vscode/webview/src/bad.ts') && v.includes('"localStorage"')));
  assert.ok(purity.violations.some((v) => v.includes('apps/vscode/webview/src/bad.ts') && v.includes('?url')));
  assert.equal(purity.violations.some((v) => v.includes('apps/vscode/ext/src/clean.ts')), false);

  const graph = analyzeGraph(
    {
      'apps/vscode/ext/src/ext.ts': `import '../../webview/src/app.js'; export const a = 1;`,
      'apps/vscode/webview/src/app.ts': `import '../../ext/src/ext.js'; export const b = 2;`,
    },
    { workspaceDirs: [], manifests: { '.': { name: 'root', private: true } } },
  );
  assert.equal(graph.ok, false);
  assert.ok(graph.layerViolations.includes('apps/vscode/ext/src/ext.ts -> apps/vscode/webview/src/app.ts'));
  assert.ok(graph.layerViolations.includes('apps/vscode/webview/src/app.ts -> apps/vscode/ext/src/ext.ts'));
});

test('readme-sync passes when README.md matches README.noslop.json and fails on drift or missing output', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fmd-readme-sync-'));
  try {
    const plan = {
      type: 'readme',
      name: 'Demo Tool',
      what: 'Does one clear job.',
      for: 'For people using Demo Tool.',
      elsewhere: [{ if: 'You want X', go: 'see [X](https://example.com).' }],
      sections: [
        {
          id: 'start',
          heading: 'Start',
          lead: 'Run the command.',
          blocks: [{ type: 'commands', lines: [{ run: 'pnpm start', does: 'Start the tool' }] }],
        },
      ],
    };
    const planPath = join(dir, 'README.noslop.json');
    const mdPath = join(dir, 'README.md');
    writeFileSync(planPath, JSON.stringify(plan, null, 2));

    // Missing README.md must fail.
    const missing = checkReadmeSync({ cwd: dir });
    assert.equal(missing.ok, false);
    assert.ok(missing.errors.some((e) => e.includes('README.md is missing')));

    // Matching README.md must pass.
    const rendered = renderNoslopReadme(plan, 'README.noslop.json', dir);
    writeFileSync(mdPath, rendered);
    const synced = checkReadmeSync({ cwd: dir });
    assert.equal(synced.ok, true);
    assert.equal(synced.checked, 1);

    // Drifted README.md must fail.
    writeFileSync(mdPath, rendered + '\nHand-edited drift\n');
    const drifted = checkReadmeSync({ cwd: dir });
    assert.equal(drifted.ok, false);
    assert.ok(drifted.errors.some((e) => e.includes('README.md does not match README.noslop.json')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
