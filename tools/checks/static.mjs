#!/usr/bin/env node
// Runs the fast static guardrail suite in one process: untracked files, code-health DAG/cycles,
// env-purity walls, asset-guard, and build-hygiene.
//   node tools/checks/static.mjs [--cwd <dir>] [--allow-untracked]
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkAssetGuard } from './asset-guard.mjs';
import { checkBuildHygiene } from './build-hygiene.mjs';
import { checkRepoHealth, formatHealthErrors } from './code-health.mjs';
import { checkEnvPurity } from './env-purity.mjs';
import { checkReadmeSync } from './readme-sync.mjs';
import { checkUntrackedFiles } from './untracked-files.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

export function runStaticChecks({
  cwd = REPO,
  env = process.env,
  allowUntracked = false,
  requireDist = false,
  skipBuildHygiene = false,
} = {}) {
  const untracked = checkUntrackedFiles({ cwd, env, allowUntracked });
  const health = checkRepoHealth({ cwd });
  const envPurity = checkEnvPurity({ cwd });
  const assetGuard = checkAssetGuard({ cwd });
  const readmeSync = checkReadmeSync({ cwd });
  const buildHygiene = skipBuildHygiene ? { ok: true, errors: [] } : checkBuildHygiene({ cwd, requireDist });
  return {
    ok: untracked.ok && health.ok && envPurity.ok && assetGuard.ok && readmeSync.ok && buildHygiene.ok,
    untracked,
    health,
    envPurity,
    assetGuard,
    readmeSync,
    buildHygiene,
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const cwdIdx = process.argv.indexOf('--cwd');
  const cliCwd = cwdIdx !== -1 && process.argv[cwdIdx + 1] ? resolve(process.argv[cwdIdx + 1]) : REPO;
  const allowUntracked = process.argv.includes('--allow-untracked');
  const requireDist = process.argv.includes('--require-dist');
  const skipBuildHygiene = process.argv.includes('--skip-build-hygiene');
  const res = runStaticChecks({ cwd: cliCwd, allowUntracked, requireDist, skipBuildHygiene });

  if (!res.untracked.ok) {
    console.error('untracked-files: untracked source/doc files found (stage with `git add` or add to .gitignore):');
    for (const f of res.untracked.files) console.error(`  ${f}`);
  } else if (res.untracked.bypassed) {
    console.warn(`untracked-files: bypassed (${res.untracked.files.length} untracked file(s))`);
  }

  for (const line of formatHealthErrors(res.health)) console.error(line);
  for (const v of res.envPurity.violations) console.error(`env-purity: ${v}`);
  for (const a of res.assetGuard.violations) console.error(`asset-guard: forbidden game asset: ${a}`);
  for (const r of res.readmeSync.errors) console.error(r);
  for (const b of res.buildHygiene.errors) console.error(b);

  if (!res.ok) process.exit(1);
  console.log(
    `static: ok (0 untracked, ${res.health.files} source files, 0 layer violations, 0 cycles, 0 env leaks, 0 game assets, ${res.readmeSync.checked} noslop READMEs in sync)`,
  );
}
