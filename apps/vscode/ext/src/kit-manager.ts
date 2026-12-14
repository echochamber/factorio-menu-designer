// Kit folder discovery, pack.json validation, wireframe catalog fallback, and async bundled kit-cli runner.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import type { PackCatalog } from '@echochamber/factorio-menu-designer';
import { WIREFRAME_CATALOG } from '@factorio-menu-designer/editor-core';

export { WIREFRAME_CATALOG };

export interface LoadedPackManifest extends PackCatalog {
  made_from?: {
    game_version?: string;
    mods?: string[];
  };
}

function expandPath(rawPath: string, workspaceRoot?: string): string {
  const expanded = rawPath.startsWith('~/') ? join(homedir(), rawPath.slice(2)) : rawPath;
  if (isAbsolute(expanded)) return resolve(expanded);
  return resolve(workspaceRoot ?? process.cwd(), expanded);
}

export function validateKitDir(
  dirPath: string,
): { ok: true; manifest: LoadedPackManifest } | { ok: false; error: string } {
  try {
    if (!existsSync(dirPath) || !statSync(dirPath).isDirectory()) {
      return { ok: false, error: `Kit directory does not exist: ${dirPath}` };
    }
    const packPath = join(dirPath, 'pack.json');
    const cssPath = join(dirPath, 'kit.css');
    if (!existsSync(packPath)) {
      return { ok: false, error: `Missing pack.json in ${dirPath}` };
    }
    if (!existsSync(cssPath)) {
      return { ok: false, error: `Missing kit.css in ${dirPath}` };
    }
    const parsed = JSON.parse(readFileSync(packPath, 'utf8')) as LoadedPackManifest;
    if (!parsed || typeof parsed !== 'object' || !parsed.icons || typeof parsed.icons !== 'object') {
      return { ok: false, error: `Invalid pack.json manifest in ${dirPath}` };
    }
    return { ok: true, manifest: parsed };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export function resolveKitWithManifest(opts: {
  configuredPath?: string;
  workspaceRoots: readonly string[];
  globalStorageDir?: string;
}): { dir: string; manifest: LoadedPackManifest } | null {
  const candidates: string[] = [];
  const configured = opts.configuredPath?.trim();
  if (configured) {
    candidates.push(expandPath(configured, opts.workspaceRoots[0]));
  }
  for (const root of opts.workspaceRoots) {
    candidates.push(join(root, 'factorio-ui-kit'));
    candidates.push(join(root, 'examples/out'));
    candidates.push(join(root, '.factorio-ui-kit'));
  }
  if (opts.globalStorageDir) {
    candidates.push(join(opts.globalStorageDir, 'kit'));
  }

  for (const dir of candidates) {
    const res = validateKitDir(dir);
    if (res.ok) return { dir, manifest: res.manifest };
  }
  return null;
}

export function resolveKitDir(opts: {
  configuredPath?: string;
  workspaceRoots: readonly string[];
  globalStorageDir?: string;
}): string | null {
  return resolveKitWithManifest(opts)?.dir ?? null;
}

export function loadKitManifestOrWireframe(
  kitDir: string | null,
  prevalidatedManifest?: LoadedPackManifest,
): {
  manifest: PackCatalog;
  kitCss?: string;
  label: string;
  isWireframe: boolean;
  resolvedDir: string | null;
} {
  if (kitDir) {
    const manifest = prevalidatedManifest ?? (() => {
      const res = validateKitDir(kitDir);
      return res.ok ? res.manifest : null;
    })();
    if (manifest) {
      const ver = manifest.made_from?.game_version?.trim();
      return {
        manifest,
        label: ver ? `Factorio ${ver}` : 'Extracted Kit',
        isWireframe: false,
        resolvedDir: kitDir,
      };
    }
  }
  return {
    manifest: WIREFRAME_CATALOG,
    label: 'Wireframe',
    isWireframe: true,
    resolvedDir: null,
  };
}

export interface RunKitCliOptions {
  kitCliPath: string;
  outDir: string;
  cacheDir: string;
  factorioPath?: string;
  nodeExecPath?: string;
  electronRunAsNode?: boolean;
  onLog?: (line: string) => void;
  signal?: AbortSignal;
}

export interface RunKitCliResult {
  ok: boolean;
  code: number | null;
  outDir: string;
  error?: string;
}

export function runKitCliProcess(opts: RunKitCliOptions): Promise<RunKitCliResult> {
  if (!existsSync(opts.kitCliPath)) {
    return Promise.resolve({
      ok: false,
      code: null,
      outDir: opts.outDir,
      error: `Missing bundled kit CLI at ${opts.kitCliPath}`,
    });
  }

  const args = [opts.kitCliPath, '--out', opts.outDir, '--cache', opts.cacheDir];
  if (opts.factorioPath?.trim()) {
    args.push('--factorio', opts.factorioPath.trim());
  }

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    ...(opts.electronRunAsNode !== false ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
  };

  return new Promise((resolvePromise) => {
    const child = spawn(opts.nodeExecPath ?? process.execPath, args, {
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let lastErrorLine = '';
    const handleChunk = (buf: Buffer, isErr: boolean) => {
      const lines = buf.toString('utf8').split(/\r?\n/);
      for (const line of lines) {
        if (!line.trim()) continue;
        opts.onLog?.(line);
        if (isErr || /fail|not found|error/i.test(line)) {
          lastErrorLine = line;
        }
      }
    };

    child.stdout.on('data', (d: Buffer) => handleChunk(d, false));
    child.stderr.on('data', (d: Buffer) => handleChunk(d, true));

    const onAbort = () => {
      child.kill();
    };
    if (opts.signal) {
      if (opts.signal.aborted) child.kill();
      else opts.signal.addEventListener('abort', onAbort, { once: true });
    }

    child.once('error', (err) => {
      opts.signal?.removeEventListener('abort', onAbort);
      resolvePromise({ ok: false, code: null, outDir: opts.outDir, error: err.message });
    });

    child.once('close', (code) => {
      opts.signal?.removeEventListener('abort', onAbort);
      if (opts.signal?.aborted) {
        resolvePromise({ ok: false, code, outDir: opts.outDir, error: 'Cancelled' });
        return;
      }
      if (code === 0) {
        resolvePromise({ ok: true, code, outDir: opts.outDir });
      } else {
        resolvePromise({
          ok: false,
          code,
          outDir: opts.outDir,
          error: lastErrorLine || `Kit extraction exited with status ${String(code)}`,
        });
      }
    });
  });
}
