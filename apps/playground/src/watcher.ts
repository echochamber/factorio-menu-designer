// Watches a Chromium FileSystemDirectoryHandle via FileSystemObserver (Chrome 129+) with a polling fallback.
import { type DirectoryHandleLike, type FileSystemObserverLike, getFileSystemObserver } from './fs-types.js';

export interface WatchStop {
  method: 'observer' | 'polling';
  stop(): void;
}

export const PROTOTYPE_FILE_RE = /\.fui\.(html|yaml|yml|lua)$/i;

export function isPrototypeFileName(name: string): boolean {
  return PROTOTYPE_FILE_RE.test(name);
}

export async function listPrototypeFiles(dir: DirectoryHandleLike): Promise<string[]> {
  const files: string[] = [];
  for await (const [name, entry] of dir.entries()) {
    if (entry.kind === 'file' && isPrototypeFileName(name)) {
      files.push(name);
    }
  }
  return files.sort();
}

export async function snapshotDirectory(dir: DirectoryHandleLike): Promise<string> {
  const parts: string[] = [];
  for await (const [name, entry] of dir.entries()) {
    if (entry.kind === 'file' && isPrototypeFileName(name)) {
      const f = await entry.getFile();
      parts.push(`${name}:${f.lastModified}:${f.size}`);
    }
  }
  return parts.sort().join('|');
}

export async function watchDirectory(
  dir: DirectoryHandleLike,
  onChange: () => void,
  intervalMs = 500,
): Promise<WatchStop> {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const trigger = () => {
    if (stopped) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!stopped) onChange();
    }, 120);
  };

  const ObserverCtor = getFileSystemObserver();
  if (ObserverCtor) {
    let observer: FileSystemObserverLike | undefined;
    try {
      observer = new ObserverCtor(() => trigger());
      await observer.observe(dir, { recursive: false });
      return {
        method: 'observer',
        stop() {
          stopped = true;
          clearTimeout(timer);
          observer?.disconnect();
        },
      };
    } catch {
      observer?.disconnect();
    }
  }

  let prev = await snapshotDirectory(dir);
  let checking = false;
  const poll = setInterval(async () => {
    if (stopped || checking) return;
    checking = true;
    try {
      const next = await snapshotDirectory(dir);
      if (next !== prev) {
        prev = next;
        trigger();
      }
    } catch {
      // Ignore transient read errors while a file is being saved atomically.
    } finally {
      checking = false;
    }
  }, intervalMs);

  return {
    method: 'polling',
    stop() {
      stopped = true;
      clearTimeout(timer);
      clearInterval(poll);
    },
  };
}
