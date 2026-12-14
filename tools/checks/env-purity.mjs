#!/usr/bin/env node
// Enforces runtime environment purity walls per architecture zone (pure, node, portable-dom, browser-dom, vscode-node).
//   node tools/checks/env-purity.mjs [--cwd <dir>]
import { lstatSync, readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listRepoSourceFiles, scanSpecifiers, stripComments } from './code-health.mjs';
import { classifyZone, ZONES } from './dep-graph.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const NODE_BUILTINS = new Set(builtinModules.map((m) => m.replace(/^node:/, '')));

const DOM_GLOBALS = [
  'window',
  'document',
  'navigator',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'HTMLElement',
  'Element',
  'Node',
  'DOMRect',
  'CustomEvent',
  'IntersectionObserver',
  'MutationObserver',
  'ResizeObserver',
  'showDirectoryPicker',
  'FileSystemObserver',
  'requestAnimationFrame',
];

const BROWSER_ONLY_STORAGE_GLOBALS = [
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'showDirectoryPicker',
  'FileSystemObserver',
];

const NODE_GLOBALS = ['process', 'Buffer', '__dirname', '__filename'];

function isNodeSpecifier(spec) {
  if (spec.startsWith('node:')) return true;
  const base = spec.split('/')[0];
  return NODE_BUILTINS.has(spec) || NODE_BUILTINS.has(base);
}

function findGlobalHits(code, globalsList) {
  if (!globalsList.length) return [];
  const stripped = stripComments(code, { stripStrings: true });
  const hits = [];
  for (const name of globalsList) {
    // Match standalone identifier references, ignoring property accesses (`.name`), object keys (`name:`), and type annotations.
    const re = new RegExp(`(?<![.\\w$])\\b${name}\\b(?!\\s*:)`, 'g');
    if (re.test(stripped)) hits.push(name);
  }
  return hits;
}

export function checkEnvPurityFiles(files, zones = ZONES) {
  const violations = [];
  const entries = files instanceof Map ? [...files.entries()] : Object.entries(files);

  for (const [relPath, raw] of entries) {
    if (!/\.(?:ts|mts|js|mjs|cjs)$/.test(relPath)) continue;
    const zInfo = classifyZone(relPath, zones);
    if (!zInfo) continue;
    const env = zones[zInfo.zone]?.env;
    if (!env) continue;

    const { runtime, staticOnly } = scanSpecifiers(raw);
    const specs = [...runtime, ...staticOnly];

    for (const spec of specs) {
      if ((env === 'pure' || env === 'portable-dom' || env === 'browser-dom') && isNodeSpecifier(spec)) {
        violations.push(`${relPath} (${env}): forbidden Node specifier "${spec}"`);
      }
      if (env !== 'browser-dom' && spec.startsWith('@codemirror/')) {
        violations.push(`${relPath} (${env}): forbidden CodeMirror specifier "${spec}"`);
      }
      if (env !== 'vscode-node' && (spec === 'vscode' || spec.startsWith('vscode/'))) {
        violations.push(`${relPath} (${env}): forbidden VS Code host specifier "${spec}"`);
      }
      if ((env === 'pure' || env === 'node' || env === 'portable-dom' || env === 'vscode-node') && /\?(?:url|raw|inline)$/.test(spec)) {
        violations.push(`${relPath} (${env}): forbidden bundler suffix "${spec}"`);
      }
      if (env === 'pure' && spec === 'wasmoon') {
        violations.push(`${relPath} (${env}): forbidden runtime specifier "${spec}"`);
      }
    }

    if (env === 'pure') {
      for (const hit of findGlobalHits(raw, [...DOM_GLOBALS, ...NODE_GLOBALS])) {
        violations.push(`${relPath} (${env}): forbidden environment global "${hit}"`);
      }
    } else if (env === 'node' || env === 'vscode-node') {
      for (const hit of findGlobalHits(raw, DOM_GLOBALS)) {
        violations.push(`${relPath} (${env}): forbidden DOM global "${hit}"`);
      }
    } else if (env === 'portable-dom') {
      for (const hit of findGlobalHits(raw, [...BROWSER_ONLY_STORAGE_GLOBALS, ...NODE_GLOBALS])) {
        violations.push(`${relPath} (${env}): forbidden host-specific global "${hit}"`);
      }
    } else if (env === 'browser-dom') {
      for (const hit of findGlobalHits(raw, NODE_GLOBALS)) {
        violations.push(`${relPath} (${env}): forbidden Node global "${hit}"`);
      }
    }
  }

  return { ok: violations.length === 0, violations: violations.sort() };
}

export function checkEnvPurity({ cwd = REPO } = {}) {
  const sourcePaths = listRepoSourceFiles(cwd);
  const files = new Map();
  for (const f of sourcePaths) {
    if (!/\.(?:ts|mts|js|mjs|cjs)$/.test(f)) continue;
    if (f.startsWith('tools/')) continue;
    const full = join(cwd, f);
    try {
      if (!lstatSync(full).isFile()) continue;
    } catch {
      continue;
    }
    files.set(f, readFileSync(full, 'utf8'));
  }
  return checkEnvPurityFiles(files);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const cwdIdx = process.argv.indexOf('--cwd');
  const cliCwd = cwdIdx !== -1 && process.argv[cwdIdx + 1] ? resolve(process.argv[cwdIdx + 1]) : REPO;
  const res = checkEnvPurity({ cwd: cliCwd });
  for (const v of res.violations) console.error(`env-purity: ${v}`);
  if (!res.ok) process.exit(1);
  console.log('env-purity: ok (0 violations)');
}
