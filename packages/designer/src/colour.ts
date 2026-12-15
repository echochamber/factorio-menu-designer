// Factorio colour values: { r, g, b, a } or [r, g, b, a]. Missing RGB channels default to 0,
// missing alpha defaults to 1 (or 255 when any channel exceeds 1, scaling all four by 255).

export type RgbaColour = [number, number, number, number];

export function toRgba(value: unknown): RgbaColour | null {
  let c: number[];
  if (Array.isArray(value)) {
    if (value.length === 0 || !value.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
    const big = value.some((v) => v > 1);
    c = [value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? (big ? 255 : 1)];
  } else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    const n = (k: string, d: number) => (typeof o[k] === 'number' && Number.isFinite(o[k] as number) ? (o[k] as number) : d);
    const big = ['r', 'g', 'b', 'a'].some((k) => n(k, 0) > 1);
    c = [n('r', 0), n('g', 0), n('b', 0), n('a', big ? 255 : 1)];
  } else {
    return null;
  }
  const scale = c.some((v) => v > 1) ? 255 : 1;
  return c.map((v) => Math.min(1, Math.max(0, v / scale))) as RgbaColour;
}

/** `rgb(r g b / a)` with RGB rounded to whole 0..255 steps and alpha to 3 decimals. */
export function cssColour(c: RgbaColour): string {
  const [r, g, b, a] = c.map((v, i) => (i < 3 ? Math.round(v * 255) : Math.round(v * 1000) / 1000));
  return a === 1 ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${a})`;
}

export function cssColourFromValue(value: unknown): string | null {
  const rgba = toRgba(value);
  return rgba ? cssColour(rgba) : null;
}
