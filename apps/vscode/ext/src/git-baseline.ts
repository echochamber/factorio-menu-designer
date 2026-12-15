// Read committed Git HEAD contents for a local menu file so VS Code diffs generated Lua against the last commit.
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, realpathSync } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { basename, dirname, join, relative, sep } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type GitHeadBaselineResult =
  | {
      ok: true;
      source: string;
      commitShort: string;
    }
  | {
      ok: false;
      reason: 'not-git' | 'untracked' | 'error';
      message: string;
    };

const MAX_GIT_FILE_BYTES = 5 * 1024 * 1024;

function toPosixPath(p: string): string {
  return sep === '/' ? p : p.split(sep).join('/');
}

export function readGitHeadFile(filePath: string): GitHeadBaselineResult {
  const dir = dirname(filePath);
  if (!existsSync(dir)) {
    return {
      ok: false,
      reason: 'not-git',
      message: 'Save this file inside a Git repository to diff generated Lua against HEAD.',
    };
  }

  let repoRoot: string;
  try {
    repoRoot = execFileSync('git', ['rev-parse', '--show-toplevel'], {
      cwd: dir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 1024 * 1024,
    }).trim();
  } catch {
    return {
      ok: false,
      reason: 'not-git',
      message: 'Open a file inside a Git repository to diff generated Lua against HEAD.',
    };
  }

  let realRoot = repoRoot;
  let realFile = filePath;
  try {
    realRoot = realpathSync(repoRoot);
  } catch {
    // Keep raw repoRoot if realpath fails.
  }
  try {
    realFile = join(realpathSync(dir), basename(filePath));
  } catch {
    // Keep raw filePath if realpath fails.
  }

  const relPath = toPosixPath(relative(realRoot, realFile));
  if (!relPath || relPath.startsWith('..')) {
    return {
      ok: false,
      reason: 'not-git',
      message: 'Open a file inside a Git repository to diff generated Lua against HEAD.',
    };
  }

  let commitShort = 'HEAD';
  try {
    commitShort = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: realRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024,
    }).trim() || 'HEAD';
  } catch {
    return {
      ok: false,
      reason: 'untracked',
      message: 'No Git commits yet. Commit this file to diff generated Lua against HEAD.',
    };
  }

  try {
    const source = execFileSync('git', ['show', `HEAD:${relPath}`], {
      cwd: realRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: MAX_GIT_FILE_BYTES,
    });
    return { ok: true, source, commitShort };
  } catch {
    return {
      ok: false,
      reason: 'untracked',
      message: 'This file is not in the last Git commit yet. Commit it to diff generated Lua against HEAD.',
    };
  }
}

export async function readGitHeadFileAsync(filePath: string): Promise<GitHeadBaselineResult> {
  const dir = dirname(filePath);
  if (!existsSync(dir)) {
    return {
      ok: false,
      reason: 'not-git',
      message: 'Save this file inside a Git repository to diff generated Lua against HEAD.',
    };
  }

  let repoRoot: string;
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', '--show-toplevel'], {
      cwd: dir,
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
    });
    repoRoot = stdout.trim();
  } catch {
    return {
      ok: false,
      reason: 'not-git',
      message: 'Open a file inside a Git repository to diff generated Lua against HEAD.',
    };
  }

  let realRoot = repoRoot;
  let realFile = filePath;
  try {
    realRoot = await realpath(repoRoot);
  } catch {
    // Keep raw repoRoot if realpath fails.
  }
  try {
    realFile = join(await realpath(dir), basename(filePath));
  } catch {
    // Keep raw filePath if realpath fails.
  }

  const relPath = toPosixPath(relative(realRoot, realFile));
  if (!relPath || relPath.startsWith('..')) {
    return {
      ok: false,
      reason: 'not-git',
      message: 'Open a file inside a Git repository to diff generated Lua against HEAD.',
    };
  }

  let commitShort = 'HEAD';
  try {
    const { stdout } = await execFileAsync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: realRoot,
      encoding: 'utf8',
      maxBuffer: 64 * 1024,
    });
    commitShort = stdout.trim() || 'HEAD';
  } catch {
    return {
      ok: false,
      reason: 'untracked',
      message: 'No Git commits yet. Commit this file to diff generated Lua against HEAD.',
    };
  }

  try {
    const { stdout: source } = await execFileAsync('git', ['show', `HEAD:${relPath}`], {
      cwd: realRoot,
      encoding: 'utf8',
      maxBuffer: MAX_GIT_FILE_BYTES,
    });
    return { ok: true, source, commitShort };
  } catch {
    return {
      ok: false,
      reason: 'untracked',
      message: 'This file is not in the last Git commit yet. Commit it to diff generated Lua against HEAD.',
    };
  }
}

const NOT_FILE_RESULT: GitHeadBaselineResult = {
  ok: false,
  reason: 'not-git',
  message: 'Save this file inside a Git repository to diff generated Lua against HEAD.',
};

/** Per-session cache + inflight deduplication for HEAD file lookups. */
export class GitBaselineCache {
  private readonly cache = new Map<string, GitHeadBaselineResult>();
  private readonly inflight = new Map<string, Promise<GitHeadBaselineResult>>();

  getSync(uriScheme: string, fsPath: string, forceRefresh = false): GitHeadBaselineResult {
    if (uriScheme !== 'file') return NOT_FILE_RESULT;
    if (!forceRefresh) {
      const cached = this.cache.get(fsPath);
      if (cached) return cached;
    }
    const result = readGitHeadFile(fsPath);
    this.cache.set(fsPath, result);
    return result;
  }

  getAsync(uriScheme: string, fsPath: string, forceRefresh = false): Promise<GitHeadBaselineResult> {
    if (uriScheme !== 'file') return Promise.resolve(NOT_FILE_RESULT);
    if (!forceRefresh) {
      const cached = this.cache.get(fsPath);
      if (cached) return Promise.resolve(cached);
      const pending = this.inflight.get(fsPath);
      if (pending) return pending;
    }
    const promise = readGitHeadFileAsync(fsPath)
      .then((res) => {
        this.cache.set(fsPath, res);
        return res;
      })
      .finally(() => {
        if (this.inflight.get(fsPath) === promise) {
          this.inflight.delete(fsPath);
        }
      });
    this.inflight.set(fsPath, promise);
    return promise;
  }

  get(fsPath: string): GitHeadBaselineResult | undefined {
    return this.cache.get(fsPath);
  }

  delete(fsPath: string): void {
    this.cache.delete(fsPath);
    this.inflight.delete(fsPath);
  }

  clear(): void {
    this.cache.clear();
    this.inflight.clear();
  }
}
