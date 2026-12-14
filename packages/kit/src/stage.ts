// Writing a stage's output so a failed run leaves the last good one: everything is written to a temporary directory
// first, then renamed into place.
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export type Files = Map<string, string | Uint8Array>;

export type StageName = 'extract' | 'normalise' | 'compile' | 'pack' | 'check' | 'page';
export const STAGES: StageName[] = ['extract', 'normalise', 'compile', 'pack', 'check', 'page'];

export interface StageResult {
  stage: StageName;
  status: 'unchanged' | 'wrote' | 'failed';
  detail: string;
  /** Set by check: the alarm (one of ours not fully compiled, or the game changed since the previous report). */
  alarm?: boolean;
}

/** Thrown with a line a person can act on; the CLI prints only its message. */
export class KitError extends Error {}

/** The key a stage's directory was last written with, or null. */
export function lastKey(manifestPath: string): string | null {
  try {
    const v = JSON.parse(readFileSync(manifestPath, 'utf8')) as { key?: unknown };
    return typeof v.key === 'string' ? v.key : null;
  } catch {
    return null;
  }
}

function writeAll(root: string, files: Files): void {
  for (const [rel, data] of files) {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, data);
  }
}

/** Replaces directory `dir` with exactly `files`: written beside it, then swapped in by rename. */
export function replaceDir(dir: string, files: Files): void {
  const tmp = `${dir}.tmp-${process.pid}`;
  const old = `${dir}.old-${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  writeAll(tmp, files);
  if (existsSync(dir)) renameSync(dir, old);
  renameSync(tmp, dir);
  rmSync(old, { recursive: true, force: true });
}

/**
 * Writes `files` into a directory other stages also write to (the pack's): all of them to a temporary directory
 * first, then each renamed over its old copy. `owned` lists what this stage wrote last time; those it no longer
 * writes are removed. Files of other stages are left alone.
 */
export function replaceFiles(dir: string, files: Files, owned: string[]): void {
  const tmp = join(dir, `.tmp-${process.pid}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  writeAll(tmp, files);
  for (const rel of files.keys()) {
    const p = join(dir, rel);
    mkdirSync(dirname(p), { recursive: true });
    renameSync(join(tmp, rel), p);
  }
  rmSync(tmp, { recursive: true, force: true });
  for (const rel of owned) if (!files.has(rel)) rmSync(join(dir, rel), { force: true });
  removeEmptyDirs(dir);
}

function removeEmptyDirs(dir: string): void {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const p = join(dir, e.name);
    removeEmptyDirs(p);
    if (readdirSync(p).length === 0) rmSync(p, { recursive: true });
  }
}
