#!/usr/bin/env node
// Fails when untracked, non-ignored source or doc files sit in the worktree so checks never miss unstaged code.
//   node tools/checks/untracked-files.mjs [--cwd <dir>]
// Set FUI_UNTRACKED_OK=1 or pass --allow-untracked to bypass intentionally while authoring.
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCE_RE = /\.(?:mjs|js|cjs|ts|mts|css|html|json|md|sh|zsh)$|(?:^|\/)(?:AGENTS\.md|\.githooks\/)/;

export function untrackedSourceFiles(cwd = REPO) {
  const raw = execFileSync('git', ['ls-files', '-z', '--others', '--exclude-standard'], { cwd, encoding: 'utf8' });
  return raw
    .split('\0')
    .filter((f) => f && SOURCE_RE.test(f))
    .sort();
}

export function checkUntrackedFiles({ cwd = REPO, env = process.env, allowUntracked = false } = {}) {
  const files = untrackedSourceFiles(cwd);
  if (allowUntracked || env.FUI_UNTRACKED_OK === '1') {
    return { ok: true, files, bypassed: files.length > 0 };
  }
  return { ok: files.length === 0, files, bypassed: false };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const cwdIdx = process.argv.indexOf('--cwd');
  const cliCwd = cwdIdx !== -1 && process.argv[cwdIdx + 1] ? resolve(process.argv[cwdIdx + 1]) : REPO;
  const allowUntracked = process.argv.includes('--allow-untracked');
  const res = checkUntrackedFiles({ cwd: cliCwd, allowUntracked });
  if (!res.ok) {
    console.error('untracked-files: untracked source/doc files found (stage with `git add` or add to .gitignore):');
    for (const f of res.files) console.error(`  ${f}`);
    process.exit(1);
  }
  if (res.bypassed) console.warn(`untracked-files: bypassed (${res.files.length} untracked file(s))`);
  else console.log('untracked-files: ok (0 untracked source files)');
}
