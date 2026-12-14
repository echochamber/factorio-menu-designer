// A style's graphical set (ElementImageSet: base, shadow, glow; or one layer) as cut-out sprites and the box each is
// drawn in. A layer is a 3 by 3 grid of parts on a sheet: a corner composition (`position` and `corner_size`), parts
// named one by one (`center`, `bottom`, ...), or one picture (`position` and `size`, cut by `border`).
import type { GamePath } from './brand.js';
import { toRgba } from './colour.js';
import { hashValue } from './json.js';
import type { RgbaColour, SpriteSpec } from './schemas.js';

export const PART_NAMES = ['left_top', 'top', 'right_top', 'left', 'center', 'right', 'left_bottom', 'bottom', 'right_bottom'] as const;

/** One layer, ready for CSS: its sprite, the slices in sheet pixels, the widths on screen and the box it is drawn in. */
export interface DrawLayer {
  role: 'base' | 'shadow' | 'glow';
  sprite: SpriteSpec;
  /** top, right, bottom, left, in sprite pixels. */
  slice: [number, number, number, number];
  /** The slices on screen (slice times scale). */
  width: [number, number, number, number];
  /** How far the box reaches outside the widget, per side (an outer layer); 0 for an inner one. */
  outset: [number, number, number, number];
  fill: boolean;
  repeat: 'stretch' | 'repeat';
}

/** Keys a layer may have that this module draws (or that change nothing on screen). Others are reported as missed. */
const LAYER_KEYS = new Set<string>([
  'filename', 'position', 'size', 'corner_size', 'scale', 'tint', 'draw_type', 'opacity', 'type', 'border',
  'top_border', 'right_border', 'bottom_border', 'left_border', 'top_width', 'bottom_width', 'left_height', 'right_height',
  'center_width', 'center_height', 'top_outer_border_shift', 'bottom_outer_border_shift', 'left_outer_border_shift',
  'right_outer_border_shift', 'load_in_minimal_mode', 'stretch_monolith_image_to_size', 'priority', 'flags', 'mipmap_count',
  'top_tiling', 'bottom_tiling', 'left_tiling', 'right_tiling', 'center_tiling_horizontal', 'center_tiling_vertical',
  ...PART_NAMES,
]);

type Raw = Record<string, unknown>;
type Box = { x: number; y: number; w: number; h: number };

const pair = (v: unknown): [number, number] | null =>
  typeof v === 'number' ? [v, v] : Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number' ? [v[0], v[1]] : null;

/** The layers of a graphical set, in the order the game draws them, each with the keys this module could not draw. */
export function setLayers(set: unknown): { role: DrawLayer['role']; layer: Raw }[] {
  if (!set || typeof set !== 'object') return [];
  const s = set as Raw;
  if ('base' in s || 'shadow' in s || 'glow' in s) {
    return (['base', 'shadow', 'glow'] as const).filter((r) => s[r] && typeof s[r] === 'object').map((role) => ({ role, layer: s[role] as Raw }));
  }
  return Object.keys(s).length ? [{ role: 'base', layer: s }] : [];
}

/** Reads one layer, or null when it draws nothing. `missed` collects the keys it could not draw. */
export function readLayer(role: DrawLayer['role'], layer: Raw, defaultFile: GamePath, missed: string[], defaultScale = 0.5): DrawLayer | null {
  if (layer.type === 'none' || Object.keys(layer).length === 0) return null;
  for (const k of Object.keys(layer)) if (!LAYER_KEYS.has(k)) missed.push(k);
  const file = (typeof layer.filename === 'string' ? layer.filename : defaultFile) as GamePath;
  const parts: (Box | null)[] = new Array(9).fill(null);
  const pos = pair(layer.position);
  const corner = pair(layer.corner_size);
  if (pos && corner) {
    const [cw, ch] = corner;
    const tw = Number(layer.center_width ?? layer.top_width ?? 1);
    const lh = Number(layer.center_height ?? layer.left_height ?? 1);
    const xs = [pos[0], pos[0] + cw, pos[0] + cw + tw];
    const ys = [pos[1], pos[1] + ch, pos[1] + ch + lh];
    const ws = [cw, tw, cw];
    const hs = [ch, lh, ch];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) parts[r * 3 + c] = { x: xs[c]!, y: ys[r]!, w: ws[c]!, h: hs[r]! };
  } else if (pos) {
    const size = pair(layer.size) ?? [1, 1];
    const b = Number(layer.border ?? 0);
    const t = Number(layer.top_border ?? b);
    const rgt = Number(layer.right_border ?? b);
    const btm = Number(layer.bottom_border ?? b);
    const l = Number(layer.left_border ?? b);
    const xs = [pos[0], pos[0] + l, pos[0] + size[0] - rgt];
    const ys = [pos[1], pos[1] + t, pos[1] + size[1] - btm];
    const ws = [l, size[0] - l - rgt, rgt];
    const hs = [t, size[1] - t - btm, btm];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      parts[r * 3 + c] = ws[c]! > 0 && hs[r]! > 0 ? { x: xs[c]!, y: ys[r]!, w: ws[c]!, h: hs[r]! } : null;
    }
  } else if (typeof layer.filename === 'string' && pair(layer.size)) {
    const size = pair(layer.size)!;
    parts[4] = { x: 0, y: 0, w: size[0], h: size[1] };
  }
  // Parts named one by one replace the composition's.
  PART_NAMES.forEach((name, i) => {
    const p = layer[name] as Raw | undefined;
    if (!p || typeof p !== 'object') return;
    const ppos = pair(p.position);
    const psize = pair(p.size) ?? [1, 1];
    if (ppos) parts[i] = { x: ppos[0], y: ppos[1], w: psize[0], h: psize[1] };
  });
  if (parts.every((p) => p === null)) return null;

  // Asymmetric Factorio buttons (confirm_button, back_button) supply full-height center/right strips alongside
  // 8px left_top/left_bottom corners. Slice any tall middle cell whose column lacks top/bottom strips so all rows align.
  const topH = Math.max(parts[0]?.h ?? 0, parts[2]?.h ?? 0);
  const botH = Math.max(parts[6]?.h ?? 0, parts[8]?.h ?? 0);
  if (topH > 0 && botH > 0) {
    for (let c = 0; c < 3; c++) {
      const mid = parts[3 + c];
      if (!parts[c] && !parts[6 + c] && mid && mid.h > topH + botH) {
        parts[c] = { x: mid.x, y: mid.y, w: mid.w, h: topH };
        parts[3 + c] = { x: mid.x, y: mid.y + topH, w: mid.w, h: mid.h - topH - botH };
        parts[6 + c] = { x: mid.x, y: mid.y + mid.h - botH, w: mid.w, h: botH };
      }
    }
  }

  const colW = [0, 1, 2].map((c) => Math.max(0, ...[0, 1, 2].map((r) => parts[r * 3 + c]?.w ?? 0)));
  const rowH = [0, 1, 2].map((r) => Math.max(0, ...[0, 1, 2].map((c) => parts[r * 3 + c]?.h ?? 0)));
  const scale = Number(layer.scale ?? defaultScale);
  const tint = toRgba(layer.tint) ?? [1, 1, 1, 1];
  const opacity = typeof layer.opacity === 'number' ? layer.opacity : 1;
  const sprite: SpriteSpec = {
    file,
    parts: parts.map((p) => (p ? { ...p } : null)),
    tint: [tint[0], tint[1], tint[2], tint[3] * opacity] as RgbaColour,
  };
  const slice: DrawLayer['slice'] = [rowH[0]!, colW[2]!, rowH[2]!, colW[0]!];
  const width = slice.map((v) => v * scale) as DrawLayer['width'];
  const outer = layer.draw_type === 'outer';
  const shift = (k: string) => Number(layer[`${k}_outer_border_shift`] ?? 0);
  const outset: DrawLayer['outset'] = outer
    ? [width[0] - shift('top'), width[1] + shift('right'), width[2] + shift('bottom'), width[3] - shift('left')]
    : [0, 0, 0, 0];
  const tiled = ['top_tiling', 'bottom_tiling', 'left_tiling', 'right_tiling', 'center_tiling_horizontal', 'center_tiling_vertical'].some((k) => layer[k] === true);
  // An outer layer's centre lies under the widget; the game draws it only when the layer names a centre of its own.
  const fill = parts[4] !== null && (!outer || (layer.center !== undefined && typeof layer.center === 'object'));
  return { role, sprite, slice, width, outset, fill, repeat: tiled ? 'repeat' : 'stretch' };
}

/** A sprite's id: a short hash of what it is cut from. */
export function spriteId(spec: SpriteSpec): string {
  return hashValue(spec).slice(0, 12);
}

/** Two layers drawn in the same box with the same slices can share one sprite, the later drawn over the earlier. */
export function sameBox(a: DrawLayer, b: DrawLayer): boolean {
  return JSON.stringify([a.slice, a.width, a.outset, a.fill, a.repeat]) === JSON.stringify([b.slice, b.width, b.outset, b.fill, b.repeat])
    && JSON.stringify(a.sprite.parts.map((p) => p && [p.w, p.h])) === JSON.stringify(b.sprite.parts.map((p) => p && [p.w, p.h]));
}
