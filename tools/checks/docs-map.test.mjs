// Verifies workspace documentation parity with pnpm-workspace.yaml/disk directories and enforces zero em dashes.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readWorkspaceManifests } from './code-health.mjs';

const REPO = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');

function listMarkdownFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) listMarkdownFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

test('AGENTS.md and docs/architecture.md stay synchronized with workspace packages and contain zero em dashes', () => {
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

  const mdFiles = listMarkdownFiles(REPO);
  const emDashHits = [];
  for (const file of mdFiles) {
    const text = readFileSync(file, 'utf8');
    if (text.includes('\u2014')) emDashHits.push(file.slice(REPO.length + 1));
  }
  assert.deepEqual(emDashHits, [], `em dashes are forbidden in docs: ${emDashHits.join(', ')}`);
});
