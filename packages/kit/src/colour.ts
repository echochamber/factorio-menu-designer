// The game's colours: `{ r, g, b, a }` or `[r, g, b, a]`; a missing channel is 0 (alpha 1); when any
// channel is over 1, all four are on the 0 to 255 scale.
import type { RgbaColour } from './schemas.js';

export function toRgba(value: unknown): RgbaColour | null {
  let c: number[];
  if (Array.isArray(value)) {
    if (!value.every((v) => typeof v === 'number')) return null;
    c = [value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? (value.some((v) => v > 1) ? 255 : 1)];
  } else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    const n = (k: string, d: number) => (typeof o[k] === 'number' ? (o[k] as number) : d);
    const big = ['r', 'g', 'b', 'a'].some((k) => n(k, 0) > 1);
    c = [n('r', 0), n('g', 0), n('b', 0), n('a', big ? 255 : 1)];
  } else return null;
  const scale = c.some((v) => v > 1) ? 255 : 1;
  return c.map((v) => Math.min(1, Math.max(0, v / scale))) as RgbaColour;
}

/** `rgb(r g b / a)` with channels rounded to whole 0 to 255 steps, so the CSS stays short and stable. */
export function cssColour(c: RgbaColour): string {
  const [r, g, b, a] = c.map((v, i) => (i < 3 ? Math.round(v * 255) : Math.round(v * 1000) / 1000));
  return a === 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${a})`;
}
