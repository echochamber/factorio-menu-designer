// Verifies workspace documentation parity with pnpm-workspace.yaml and disk directories.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readWorkspaceManifests } from './code-health.mjs';

const REPO = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');

test('AGENTS.md and docs/architecture.md stay synchronized with workspace packages', () => {
  const { workspaceDirs } = readWorkspaceManifests(REPO);
  const agentsPath = join(REPO, 'AGENTS.md');
  const archPath = join(REPO, 'docs/architecture.md');

  assert.equal(existsSync(agentsPath), true, 'root AGENTS.md must exist');
  assert.equal(existsSync(archPath), true, 'docs/architecture.md must exist');

  const agentsText = readFileSync(agentsPath, 'utf8');
  const archText = readFileSync(archPath, 'utf8');

  for (const dir of workspaceDirs) {
    assert.equal(agentsText.includes(dir), true, `AGENTS.md map must list ${dir}`);
    assert.equal(archText.includes(dir), true, `docs/architecture.md must list ${dir}`);
  }

  for (const m of agentsText.matchAll(/\b((?:packages|apps)\/[a-z0-9-]+)\b/g)) {
    const dir = m[1];
    assert.equal(existsSync(join(REPO, dir)), true, `AGENTS.md references missing directory ${dir}`);
  }
});
