#!/usr/bin/env node
// Fails if any Factorio game asset or extracted kit output (PNG, fonts, audio, kit.css, pack.json) is tracked or present in source trees.
//   node tools/checks/asset-guard.mjs [--cwd <dir>]
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const FORBIDDEN_ASSET_EXT_RE = /\.(?:png|jpe?g|webp|gif|bmp|ico|ttf|otf|woff2?|ogg|wav|mp3|zip)$/i;
const FORBIDDEN_KIT_OUTPUT_RE = /(?:^|\/)(?:kit\.css|icons\.css|icons\.html|pack\.json|parity\.json|parity\.html|data-raw-dump\.json)$/i;
// Reviewed documentation screenshots and recordings are allowlisted only under docs/media/ and apps/vscode/media/.
const ALLOWED_DOC_MEDIA_RE = /^(?:docs|apps\/vscode)\/media\/[^/]+\.(?:png|jpe?g|webp|gif|webm)$/i;

export function findAssetViolations(filePaths) {
  const violations = [];
  for (const raw of filePaths) {
    const f = raw.replaceAll('\\', '/');
    if (!f || f.includes('node_modules/') || f.includes('/dist/')) continue;
    if (ALLOWED_DOC_MEDIA_RE.test(f)) continue;
    if (FORBIDDEN_ASSET_EXT_RE.test(f) || FORBIDDEN_KIT_OUTPUT_RE.test(f)) {
      violations.push(f);
    }
  }
  return violations.sort();
}

export function checkAssetGuard({ cwd = REPO } = {}) {
  const tracked = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd, encoding: 'utf8' },
  )
    .split('\0')
    .filter(Boolean);
  const violations = findAssetViolations(tracked);
  return { ok: violations.length === 0, checked: tracked.length, violations };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const cwdIdx = process.argv.indexOf('--cwd');
  const cliCwd = cwdIdx !== -1 && process.argv[cwdIdx + 1] ? resolve(process.argv[cwdIdx + 1]) : REPO;
  const res = checkAssetGuard({ cwd: cliCwd });
  for (const v of res.violations) console.error(`asset-guard: forbidden game art or kit artifact in repo: ${v}`);
  if (!res.ok) process.exit(1);
  console.log(`asset-guard: ok (${res.checked} files clean)`);
}
