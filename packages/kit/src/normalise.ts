// Stage 2: folds every style's parent chain into one flat style and says where it came from (theirs, ours, other).
// A property no schema knows is kept in `unknown`, never dropped.
import type { GamePath, StyleName } from './brand.js';
import { compareStrings } from './json.js';
import type { ExtractSet, NormalStyle, NormalisedStyles, Origin } from './schemas.js';
import { SHORTHANDS, isKnown, isNestedStyle, valueSchema } from './style-types.js';

export interface OursOption {
  /** A style whose name starts with this, and is not in theirs, is ours (`my_ui_`). */
  prefix: string;
}

type Raw = Record<string, unknown>;

const isStyle = (v: unknown): v is Raw => !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as Raw).type === 'string';

/**
 * The parent of a style that names none: the default style of its type (`button` for a button_style), as the game
 * does. The default style itself has none.
 */
export function defaultParent(table: Raw, name: string | null, type: string): string | undefined {
  const root = type.replace(/_style$/, '');
  return root !== name && isStyle(table[root]) && (table[root] as Raw).type === type ? root : undefined;
}

/** Folds `child` over `parent`: the child's values win, a child's shorthand clears what it covers, nested styles fold too. */
export function foldProperties(parent: Raw, child: Raw): Raw {
  const out: Raw = { ...parent };
  for (const [k, v] of Object.entries(child)) {
    if (k === 'parent') continue;
    for (const covered of SHORTHANDS[k] ?? []) delete out[covered];
    const before = out[k];
    out[k] = isNestedStyle(k) && isStyle(before) && isStyle(v) ? foldProperties(before, v) : v;
  }
  return out;
}

export function normaliseStyles(theirs: ExtractSet, ours: ExtractSet, option: OursOption): Pick<NormalisedStyles, 'styles'> {
  const table = ours.gui_style;
  const styles: Record<string, NormalStyle> = {};
  const folded = new Map<string, { properties: Raw; parents: string[] }>();
  const fold = (name: string, seen: string[]): { properties: Raw; parents: string[] } => {
    const done = folded.get(name);
    if (done) return done;
    const raw = table[name];
    if (!isStyle(raw)) throw new Error(`style ${seen.at(-1) ?? name} names parent ${name}, which is not a style`);
    if (seen.includes(name)) throw new Error(`style ${name}: its parent chain loops (${[...seen, name].join(' > ')})`);
    let result: { properties: Raw; parents: string[] };
    const parent = typeof raw.parent === 'string' ? raw.parent : defaultParent(table, name, String(raw.type));
    if (typeof parent === 'string') {
      const up = fold(parent, [...seen, name]);
      result = { properties: foldProperties(up.properties, raw), parents: [parent, ...up.parents] };
    } else {
      const { parent: _drop, ...own } = raw;
      result = { properties: own, parents: [] };
    }
    folded.set(name, result);
    return result;
  };
  for (const name of Object.keys(table).sort(compareStrings)) {
    if (!isStyle(table[name])) continue;
    const { properties, parents } = fold(name, []);
    const type = String(properties.type);
    const unknown: string[] = [];
    const invalid: Record<string, string> = {};
    for (const [k, v] of Object.entries(properties)) {
      if (!isKnown(type, k)) { unknown.push(k); continue; }
      const parsed = valueSchema(k).safeParse(v);
      if (!parsed.success) invalid[k] = parsed.error.issues[0]?.message ?? 'unexpected value';
    }
    const inTheirs = Object.hasOwn(theirs.gui_style, name);
    const origin: Origin = inTheirs ? 'theirs' : option.prefix && name.startsWith(option.prefix) ? 'ours' : 'other';
    const style: NormalStyle = {
      type,
      origin,
      parents: parents as StyleName[],
      properties,
      unknown: unknown.sort(compareStrings),
      invalid,
    };
    if (inTheirs && JSON.stringify(theirs.gui_style[name]) !== JSON.stringify(table[name])) style.modified = true;
    styles[name] = style;
  }
  return { styles: styles as NormalisedStyles['styles'] };
}

/** The fonts by name: family, size and the family's file. */
export function normaliseFonts(set: ExtractSet, families: Record<string, GamePath>): NormalisedStyles['fonts'] {
  const out: NormalisedStyles['fonts'] = {};
  for (const name of Object.keys(set.fonts).sort(compareStrings)) {
    const f = set.fonts[name]!;
    const family = String(f.from ?? name);
    out[name] = { family, size: Number(f.size ?? 14), file: families[family] ?? null };
  }
  return out;
}
