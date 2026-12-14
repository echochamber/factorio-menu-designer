// Canonical JSON and hashing: sorted keys and a fixed layout, so the same value always gives the same bytes.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Sha256 } from './brand.js';

/** Returns `value` with every object's keys sorted, recursively. Arrays keep their order. */
export function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value).sort(compareStrings)) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = sortKeys(v);
    }
    return out;
  }
  return value;
}

/** Byte order, not locale order, so two machines sort alike. */
export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Sorted keys, one space of indent, a trailing newline. */
export function canonicalJson(value: unknown): string {
  return `${JSON.stringify(sortKeys(value), null, 1)}\n`;
}

export function sha256(data: string | Uint8Array): Sha256 {
  return createHash('sha256').update(data).digest('hex') as Sha256;
}

/** The hash of a value's canonical JSON. */
export function hashValue(value: unknown): Sha256 {
  return sha256(canonicalJson(value));
}

let code: Sha256 | undefined;
/** A hash of this library's own compiled code, in every stage's key: a change to an adapter reruns the stages. */
export function codeHash(): Sha256 {
  if (code) return code;
  const dir = dirname(fileURLToPath(import.meta.url));
  const parts = readdirSync(dir).filter((f) => f.endsWith('.js') && !f.endsWith('.test.js')).sort(compareStrings);
  code = sha256(parts.map((f) => `${f} ${sha256(readFileSync(join(dir, f)))}`).join('\n'));
  return code;
}
