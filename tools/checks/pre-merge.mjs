#!/usr/bin/env node
// Shared pre-merge / pre-push verification gate (`pnpm check`).
// Runs static checks, builds all workspace packages cleanly, verifies build hygiene, and runs all Vitest + node:test suites.
//   node tools/checks/pre-merge.mjs [--cwd <dir>] [--allow-untracked] [--skip-build] [--skip-tests]
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function runStep(label, cmd, args, cwd) {
  console.log(`[check] ${label}...`);
  const res = spawnSync(cmd, args, {
    cwd,
    env: process.env,
    stdio: 'inherit',
  });
  if (res.error || res.status !== 0) {
    console.error(`[check] FAILED at "${label}" (exit ${res.status ?? 1})`);
    process.exit(res.status ?? 1);
  }
}

function main() {
  const cwdIdx = process.argv.indexOf('--cwd');
  const cwd = cwdIdx !== -1 && process.argv[cwdIdx + 1] ? resolve(process.argv[cwdIdx + 1]) : REPO;
  const allowUntracked = process.argv.includes('--allow-untracked');
  const skipBuild = process.argv.includes('--skip-build');
  const skipTests = process.argv.includes('--skip-tests');

  const staticArgs = [join(cwd, 'tools/checks/static.mjs'), '--cwd', cwd];
  if (allowUntracked) staticArgs.push('--allow-untracked');
  if (!skipBuild) staticArgs.push('--skip-build-hygiene');
  runStep('static checks (layer DAG, cycles, env purity, asset guard)', process.execPath, staticArgs, cwd);

  if (!skipBuild) {
    runStep('workspace build', 'pnpm', ['--dir', cwd, 'build'], cwd);
    runStep(
      'build hygiene (dist freshness & publishable outputs)',
      process.execPath,
      [join(cwd, 'tools/checks/build-hygiene.mjs'), '--cwd', cwd, '--require-dist'],
      cwd,
    );
  }

  if (!skipTests) {
    runStep('workspace unit & tarball tests', 'pnpm', ['--dir', cwd, 'test'], cwd);
  }

  console.log('[check] ALL GATES PASSED');
}

main();
