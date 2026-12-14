// The pack carries the game's art, which its licence keeps out of anything distributed. findPackLeaks lists files
// under the given roots (a mod's folder, a release script) that name the pack or hold one of its files.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

export interface LeakOptions {
  /** The repo root, for the paths in the result. */
  root: string;
  /** Directories and files to search (absolute). */
  search: string[];
  /** Strings no file there may contain (the pack's directory, `kit.css`, ...). */
  names: string[];
  /** The pack's own files: a file with the same name and size counts as a copy. */
  packFiles?: { name: string; bytes: number }[];
}

export function findPackLeaks(o: LeakOptions): string[] {
  const out: string[] = [];
  const copies = new Map((o.packFiles ?? []).map((f) => [f.name, f.bytes]));
  const visit = (p: string) => {
    const s = statSync(p, { throwIfNoEntry: false });
    if (!s) return;
    if (s.isDirectory()) {
      for (const e of readdirSync(p).sort()) if (e !== 'node_modules' && e !== '.git') visit(join(p, e));
      return;
    }
    const rel = relative(o.root, p);
    if (copies.get(basename(p)) === s.size) { out.push(`${rel}: a copy of the pack's ${basename(p)}`); return; }
    if (s.size > 2 * 1024 * 1024 || /\.(png|jpg|ogg|wav|blend|dat|zip)$/i.test(p)) return;
    const text = readFileSync(p, 'utf8');
    for (const n of o.names) if (text.includes(n)) out.push(`${rel}: names ${n}`);
  };
  for (const s of o.search) visit(s);
  return out;
}
