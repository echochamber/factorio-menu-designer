// The schemas of every stage's output. Each file starts with `"schema": "factorio-ui-kit/<name>@<major>"`; a reader
// refuses an unknown major, and an added optional field is not a new major. `jsonSchemas()` gives them as JSON Schema,
// so a page (or anything else) can read the outputs without this code.
import { z } from 'zod';
import { GamePath, GameVersion, Sha256, StyleName } from './brand.js';

export const LIBRARY_VERSION = '0.1.0';

/** The schema tag a file of `name` at `major` carries. */
export const schemaTag = (name: string, major: number) => `factorio-ui-kit/${name}@${major}` as const;

/** What an output was made from: enough to tell whether it is current, and to name it in a report. */
export const MadeFrom = z.object({
  game_version: GameVersion,
  /** The mods loaded, sorted: `base`, `space-age`, ... */
  mods: z.array(z.string()),
  /** Each input by name (a file or an earlier stage's output) and its hash. */
  inputs: z.record(z.string(), Sha256),
  library_version: z.string(),
});
export type MadeFrom = z.infer<typeof MadeFrom>;

const header = <N extends string>(name: N) => ({
  schema: z.literal(schemaTag(name, 1)),
  made_from: MadeFrom,
  /** A hash of the inputs' hashes, the options and the library version: a stage whose key matches writes nothing. */
  key: Sha256,
});

/** A colour as the game gives it, made 0 to 1 a channel. */
export const Rgba = z.tuple([z.number(), z.number(), z.number(), z.number()]);
export type RgbaColour = z.infer<typeof Rgba>;

// Stage 1: extract.

export const IconLayer = z.object({
  file: GamePath,
  /** The square (or width, when `height` is set) cut from the file's top left (or from `position`): the first mipmap. */
  size: z.number(),
  height: z.number().optional(),
  position: z.tuple([z.number(), z.number()]).optional(),
  tint: Rgba.optional(),
  scale: z.number().optional(),
  shift: z.tuple([z.number(), z.number()]).optional(),
  /** The sprite's `invert_colors` (utility/close_black). */
  invert: z.boolean().optional(),
});

export const IconSpec = z.object({ layers: z.array(IconLayer).min(1) });
export type IconSpec = z.infer<typeof IconSpec>;

/** One dump's share: the gui-style table, the fonts, and (for the set with the icons asked for) their sprites. */
export const ExtractSet = z.object({
  mods: z.array(z.string()),
  gui_style: z.record(z.string(), z.unknown()),
  fonts: z.record(z.string(), z.record(z.string(), z.unknown())),
  icons: z.record(z.string(), IconSpec),
});
export type ExtractSet = z.infer<typeof ExtractSet>;

export const ExtractManifest = z.object({
  ...header('extract-manifest'),
  /** The two dumps: theirs (the game's own mods) and ours (with the mods the options name). */
  sets: z.object({ theirs: z.string(), ours: z.string() }),
  /** Font family (a font's `from`) to its first file in the English locale, as the game picks it. */
  families: z.record(z.string(), GamePath),
  /** The game files copied, by their game path: the file under files/ and its hash. */
  files: z.record(z.string(), z.object({ path: z.string(), sha256: Sha256, bytes: z.number() })),
});
export type ExtractManifest = z.infer<typeof ExtractManifest>;

// Stage 2: normalise.

export const Origin = z.enum(['theirs', 'ours', 'other']);
export type Origin = z.infer<typeof Origin>;

export const NormalStyle = z.object({
  type: z.string(),
  origin: Origin,
  /** Its parents, nearest first. */
  parents: z.array(StyleName),
  /** Every property after its parents' are folded in, by the game's names (a child's `padding` replaces a parent's `top_padding`). */
  properties: z.record(z.string(), z.unknown()),
  /** Properties no schema for its type knows: kept, not dropped. */
  unknown: z.array(z.string()),
  /** Known properties whose value has a shape the schema does not expect, with why. */
  invalid: z.record(z.string(), z.string()),
  /** A style of theirs that the ours dump has with other values (a mod changed it). */
  modified: z.boolean().optional(),
});
export type NormalStyle = z.infer<typeof NormalStyle>;

export const NormalFont = z.object({ family: z.string(), size: z.number(), file: GamePath.nullable() });

export const NormalisedStyles = z.object({
  ...header('normalised-styles'),
  styles: z.record(StyleName, NormalStyle),
  fonts: z.record(z.string(), NormalFont),
});
export type NormalisedStyles = z.infer<typeof NormalisedStyles>;

// Stage 3: compile.

export const StyleStatus = z.enum(['full', 'partial', 'no-adapter']);
export type StyleStatus = z.infer<typeof StyleStatus>;

export const CompiledClass = z.object({
  type: z.string(),
  origin: Origin,
  status: StyleStatus,
  /** Properties an adapter compiled. */
  compiled: z.array(z.string()),
  /** Properties with no adapter for this type, or parts of one an adapter could not draw (`hovered_graphical_set.glow`). */
  missed: z.array(z.string()),
});
export type CompiledClass = z.infer<typeof CompiledClass>;

/** A sprite cut from a game file: a 3 by 3 grid of parts (a part may be empty), tinted. */
export const SpritePart = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).nullable();
export const SpriteSpec = z.object({
  file: GamePath,
  /** left_top, top, right_top, left, center, right, left_bottom, bottom, right_bottom. */
  parts: z.array(SpritePart).length(9),
  tint: Rgba,
  /** Shared with the next layer drawn in the same box (a glow over a shadow): drawn over this one. */
  over: z.string().optional(),
});
export type SpriteSpec = z.infer<typeof SpriteSpec>;

export const CompiledKit = z.object({
  ...header('compiled-kit'),
  classes: z.record(StyleName, CompiledClass),
  /** The adapters the compiler has: which properties of which style types each handles. */
  adapters: z.record(z.string(), z.object({ properties: z.array(z.string()), types: z.array(z.string()) })),
  sprites: z.record(z.string(), SpriteSpec),
  /** Font family to the face name the CSS uses. */
  font_faces: z.record(z.string(), z.string()),
  css: z.string(),
});
export type CompiledKit = z.infer<typeof CompiledKit>;

// Stage 4: pack.

export const Rect = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });

export const PackManifest = z.object({
  ...header('pack-manifest'),
  files: z.record(z.string(), z.object({ sha256: Sha256, bytes: z.number() })),
  /** Each sprite's place in atlas.png (kit.css carries each as its own data: URI, since a border-image cannot crop). */
  sprites: z.record(z.string(), Rect),
  /** Each icon's place in icons.png (inline mode) or file path (external mode) and the class that draws it. */
  icons: z.record(z.string(), Rect.extend({ class: z.string(), file: z.string().optional() })),
  fonts: z.record(z.string(), z.object({ file: GamePath, face: z.string(), bytes: z.number() })),
  /** Every style compiled from gui-style.default, with its widget type and compiler support status. */
  styles: z.record(z.string(), z.object({ type: z.string(), status: StyleStatus })).optional(),
});
export type PackManifest = z.infer<typeof PackManifest>;

// Stage 5: check.

export const StyleChange = z.object({
  kind: z.enum(['added', 'removed', 'changed']),
  properties_added: z.array(z.string()).optional(),
  properties_removed: z.array(z.string()).optional(),
  properties_changed: z.array(z.string()).optional(),
});

export const ParityStyle = z.object({
  type: z.string(),
  origin: Origin,
  status: StyleStatus,
  /** For `partial`: the properties that missed. */
  missed: z.array(z.string()),
  /** Against the previous report; null when nothing changed or there is no previous report. */
  changed: StyleChange.nullable(),
  /** A short hash of each folded property's value, which the next report compares. */
  property_hashes: z.record(z.string(), z.string()),
});

export const ParitySummary = z.object({
  styles: z.object({ theirs: z.number(), ours: z.number(), other: z.number() }),
  ours: z.object({ full: z.number(), partial: z.number(), no_adapter: z.number() }),
  theirs: z.object({ full: z.number(), partial: z.number(), no_adapter: z.number() }),
  unknown_properties: z.number(),
  properties_without_adapter: z.number(),
  changes: z.object({ added: z.number(), removed: z.number(), changed: z.number() }),
  /** Files the pack is made from (the game's and our mods') whose hash differs from the previous report's. */
  files_changed: z.number(),
  /** The game or its mods differ from the previous report's. */
  game_changed: z.boolean(),
});
export type ParitySummary = z.infer<typeof ParitySummary>;

export const ParityReport = z.object({
  ...header('parity-report'),
  game: z.object({ version: GameVersion, mods: z.array(z.string()) }),
  previous: z.object({ game_version: GameVersion, sha256: Sha256 }).nullable(),
  styles: z.record(StyleName, ParityStyle),
  /** By `<style type>.<property>`: the adapter that handles it (null: work to add) and how many styles use it. */
  properties: z.record(z.string(), z.object({ adapter: z.string().nullable(), styles: z.number() })),
  /** Properties no schema knows, with the styles that set them: new on the game's side. */
  unknown: z.record(z.string(), z.object({ styles: z.array(StyleName), reason: z.enum(['unknown', 'invalid']) })),
  /** Every file the pack is made from, by game path, and its hash: a changed sprite of ours shows here by name. */
  files: z.record(z.string(), Sha256),
  /** Files added, removed or changed since the previous report. */
  files_changed: z.array(z.string()),
  summary: ParitySummary,
});
export type ParityReport = z.infer<typeof ParityReport>;

export const SCHEMAS = {
  'extract-manifest': ExtractManifest,
  'normalised-styles': NormalisedStyles,
  'compiled-kit': CompiledKit,
  'pack-manifest': PackManifest,
  'parity-report': ParityReport,
} as const;
export type SchemaName = keyof typeof SCHEMAS;

/** Parses `text` as a file of `name`, refusing another schema or an unknown major. */
export function readOutput<N extends SchemaName>(name: N, text: string): z.infer<(typeof SCHEMAS)[N]> {
  const value = JSON.parse(text) as { schema?: unknown };
  const tag = String(value?.schema ?? '');
  const m = /^factorio-ui-kit\/([a-z-]+)@(\d+)$/.exec(tag);
  if (!m || m[1] !== name) throw new Error(`not a ${name} file (schema "${tag}")`);
  if (m[2] !== '1') throw new Error(`${name}@${m[2]} is newer than this library reads (${name}@1): update factorio-ui-kit`);
  return SCHEMAS[name].parse(value) as z.infer<(typeof SCHEMAS)[N]>;
}

/** Every output's JSON Schema, by name. */
export function jsonSchemas(): Record<SchemaName, unknown> {
  const out = {} as Record<SchemaName, unknown>;
  for (const [name, schema] of Object.entries(SCHEMAS) as [SchemaName, z.ZodType][]) {
    out[name] = { $id: schemaTag(name, 1), ...z.toJSONSchema(schema, { target: 'draft-2020-12' }) };
  }
  return out;
}
