// Stage 1: runs the game's `--dump-data` twice (theirs: the game's own mods; ours: with the mods the options name),
// keeps the gui-style table, the fonts and the sprites of the icons asked for, and copies the files they name.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { GamePath, GameVersion } from './brand.js';
import { toRgba } from './colour.js';
import { canonicalJson, codeHash, compareStrings, hashValue, sha256 } from './json.js';
import { type ExtractManifest, type ExtractSet, type IconSpec, LIBRARY_VERSION, schemaTag } from './schemas.js';
import { type Files, KitError } from './stage.js';

export const ICON_CATEGORIES = [
  'item',
  'fluid',
  'virtual-signal',
  'utility',
  'entity',
  'recipe',
  'technology',
  'item-group',
  'quality',
  'space-location',
  'tile',
] as const;
export type IconCategory = (typeof ICON_CATEGORIES)[number];

export const DEFAULT_ICON_CATEGORIES: readonly IconCategory[] = [
  'item',
  'fluid',
  'virtual-signal',
  'utility',
  'entity',
  'recipe',
  'technology',
  'item-group',
  'quality',
  'space-location',
];

export interface ExtractOptions {
  /** The game's read-data directory (holds base/, core/, space-age/). */
  dataDir: string;
  /** The game's binary, only to notice an update that keeps the version. */
  binary?: string;
  /** Runs the game with `args`, its write-data in `writeDataDir`. Throws when the game fails. */
  run: (args: string[], writeDataDir: string) => void;
  /** Our mods: name to folder. Loaded in the ours dump; their files resolve `__<name>__/` paths. */
  mods: Record<string, string>;
  /** Sprite paths to pack as icons: `item/iron-plate`, `utility/close`, `my-custom-sprite` (a sprite). */
  icons: string[];
  /** Also pack the icon of every item in these subgroups (`my-mod-subgroup`), so a new one comes in by itself. */
  iconSubgroups?: string[];
  /** Extract all icons from the game dump (`true` for DEFAULT_ICON_CATEGORIES, or an explicit list of categories). */
  allIcons?: boolean | readonly IconCategory[];
  /** Where fresh write-data directories go (removed after). */
  scratchDir: string;
  locale?: string;
}

type Raw = Record<string, unknown>;

export function gameVersion(dataDir: string): GameVersion {
  const p = join(dataDir, 'base', 'info.json');
  if (!existsSync(p)) throw new KitError(`no game at ${dataDir} (no base/info.json): install Factorio or set FACTORIO_BIN`);
  return String((JSON.parse(readFileSync(p, 'utf8')) as Raw).version) as GameVersion;
}

/** The game's own mods that load without a mod list (base and the expansions), sorted. */
export function builtinMods(dataDir: string): string[] {
  return readdirSync(dataDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name !== 'core' && existsSync(join(dataDir, e.name, 'info.json')))
    .map((e) => e.name)
    .sort(compareStrings);
}

function hashTree(dir: string): string {
  const parts: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => compareStrings(a.name, b.name))) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() || e.isSymbolicLink()) parts.push(`${relative(dir, p)} ${sha256(readFileSync(p))}`);
    }
  };
  walk(dir);
  return sha256(parts.join('\n'));
}

/** The extract key: changes when the game, our mods' files, the icons asked for or the library change. */
export function extractKey(o: ExtractOptions): { key: string; inputs: Record<string, string> } {
  const inputs: Record<string, string> = { game: hashValue({ version: gameVersion(o.dataDir), binary: o.binary ? statOf(o.binary) : null }) };
  for (const name of Object.keys(o.mods).sort(compareStrings)) inputs[`mod:${name}`] = hashTree(o.mods[name]!);
  const allIconsKey = o.allIcons === true ? [...DEFAULT_ICON_CATEGORIES] : Array.isArray(o.allIcons) ? [...o.allIcons].sort(compareStrings) : false;
  const key = hashValue({ inputs, icons: [...o.icons].sort(compareStrings), subgroups: o.iconSubgroups ?? [], allIcons: allIconsKey, locale: o.locale ?? 'en', library: LIBRARY_VERSION, code: codeHash() });
  return { key, inputs };
}

function statOf(p: string): unknown {
  try {
    const s = statSync(p);
    return { size: s.size, mtime: Math.floor(s.mtimeMs) };
  } catch {
    throw new KitError(`no game binary at ${p}: install Factorio or set FACTORIO_BIN`);
  }
}

function dump(o: ExtractOptions, mods: Record<string, string>, label: string): Raw {
  mkdirSync(o.scratchDir, { recursive: true });
  const dir = mkdtempSync(join(o.scratchDir, `dump-${label}-`));
  try {
    mkdirSync(join(dir, 'mods'));
    for (const [name, path] of Object.entries(mods)) symlinkSync(path, join(dir, 'mods', name));
    const wd = join(dir, 'wd');
    try {
      o.run(['--mod-directory', join(dir, 'mods'), '--dump-data'], wd);
    } catch (e) {
      throw new KitError(`the game's --dump-data failed (${label}): ${(e as Error).message.split('\n')[0]}`);
    }
    const out = join(wd, 'script-output', 'data-raw-dump.json');
    if (!existsSync(out)) throw new KitError(`the game wrote no data-raw-dump.json (${label}); see its log in ${wd}`);
    return JSON.parse(readFileSync(out, 'utf8')) as Raw;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function guiStyle(raw: Raw): Raw {
  const table = (raw['gui-style'] as Raw | undefined)?.default as Raw | undefined;
  if (!table) throw new KitError('the dump has no gui-style "default" table');
  return table;
}

/** Every `filename` a value names, at any depth. */
function filenames(v: unknown, out: Set<string>): void {
  if (Array.isArray(v)) for (const x of v) filenames(x, out);
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (k === 'filename' && typeof x === 'string' && /\.png$/.test(x)) out.add(x);
      else filenames(x, out);
    }
  }
}

const ITEMISH = (p: Raw | undefined) => !!p && typeof p.stack_size === 'number';

const NON_ENTITY_TYPES = new Set([
  'item', 'fluid', 'virtual-signal', 'recipe', 'technology', 'item-group', 'item-subgroup',
  'quality', 'space-location', 'planet', 'tile', 'utility-sprites', 'gui-style', 'font',
  'sprite', 'shortcut', 'achievement', 'tips-and-tricks-item', 'tips-and-tricks-item-category',
  'damage-type', 'ammo-category', 'fuel-category', 'recipe-category', 'resource-category',
  'module-category', 'equipment-category', 'collision-layer', 'custom-input', 'mouse-cursor',
  'ambient-sound', 'noise-expression', 'noise-function', 'autoplace-control', 'surface-property',
  'surface', 'airborne-pollutant', 'burner-usage', 'deliver-category', 'procession',
  'procession-layer-inheritance-group', 'impact-category', 'trigger-target-type', 'map-gen-presets',
  'map-settings', 'difficulty-settings', 'utility-constants', 'utility-sounds', 'god-controller',
  'editor-controller', 'spectator-controller', 'remote-controller', 'simulation-definitions',
  'named-noise-expressions', 'named-noise-functions', 'build-entity-achievement',
  'combat-robot-count-achievement', 'complete-objective-achievement', 'construct-with-robots-achievement',
  'create-platform-achievement', 'deconstruct-with-robots-achievement', 'deliver-by-robots-achievement',
  'deplete-resource-achievement', 'destroy-cliff-achievement', 'dont-build-entity-achievement',
  'dont-craft-manually-achievement', 'dont-kill-manually-achievement', 'dont-research-before-researching-achievement',
  'dont-use-entity-in-energy-production-achievement', 'equip-armor-achievement', 'group-attack-achievement',
  'kill-achievement', 'module-transfer-achievement', 'place-equipment-achievement',
  'player-damaged-achievement', 'produce-achievement', 'produce-per-hour-achievement',
  'research-achievement', 'research-with-science-pack-achievement', 'shoot-achievement',
  'space-connection-distance-traveled-achievement', 'train-path-achievement', 'use-entity-in-energy-production-achievement',
  'use-item-achievement', 'change-surface-achievement',
]);

function hasIconData(p: Raw | undefined): boolean {
  if (!p) return false;
  if (typeof p.icon === 'string' && p.icon.length > 0) return true;
  if (Array.isArray(p.icons) && p.icons.length > 0) return true;
  return false;
}

/** Resolves a sprite path the way the game does, from a dump. */
export function resolveIcon(raw: Raw, path: string): IconSpec {
  const [kind, ...rest] = path.split('/');
  const name = rest.join('/');
  const proto = (type: string, n: string) => (raw[type] as Raw | undefined)?.[n] as Raw | undefined;
  let p: Raw | undefined;
  if (!name) {
    p = proto('sprite', kind!);
    if (!p) throw new KitError(`icon ${path}: no sprite prototype of that name`);
    return spriteSpec(p, path);
  }
  if (kind === 'utility') {
    p = ((raw['utility-sprites'] as Raw | undefined)?.default as Raw | undefined)?.[name] as Raw | undefined;
    if (!p) throw new KitError(`icon ${path}: no utility sprite of that name`);
    return spriteSpec(p, path);
  }
  if (kind === 'item') {
    p = proto('item', name) ?? Object.keys(raw).map((t) => proto(t, name)).find(ITEMISH);
  } else if (kind === 'entity') {
    p = Object.keys(raw)
      .filter((t) => !NON_ENTITY_TYPES.has(t))
      .map((t) => proto(t, name))
      .find((x) => x && !ITEMISH(x) && hasIconData(x));
  } else if (kind === 'space-location') {
    p = proto('space-location', name) ?? proto('planet', name);
  } else p = proto(kind!, name);
  if (!p) throw new KitError(`icon ${path}: no ${kind} of that name`);
  const icons = Array.isArray(p.icons) ? (p.icons as Raw[]) : p.icon ? [{ icon: p.icon, icon_size: p.icon_size }] : [];
  if (!icons.length) throw new KitError(`icon ${path}: the ${kind} has no icon`);
  return {
    layers: icons.map((l) => {
      if (typeof l.icon !== 'string' || !l.icon.endsWith('.png')) {
        throw new KitError(`icon ${path}: layer has no png icon path`);
      }
      const tint = l.tint === undefined ? undefined : toRgba(l.tint) ?? undefined;
      const scale = typeof l.scale === 'number' && Number.isFinite(l.scale) ? l.scale : undefined;
      const shift =
        Array.isArray(l.shift) && l.shift.length === 2 && typeof l.shift[0] === 'number' && typeof l.shift[1] === 'number'
          ? ([l.shift[0], l.shift[1]] as [number, number])
          : undefined;
      const size = Number(l.icon_size ?? p!.icon_size ?? 64);
      if (!Number.isFinite(size) || size <= 0) throw new KitError(`icon ${path}: invalid icon_size`);
      return {
        file: String(l.icon) as GamePath,
        size,
        ...(tint ? { tint } : {}),
        ...(scale !== undefined ? { scale } : {}),
        ...(shift ? { shift } : {}),
      };
    }),
  };
}

function spriteSpec(p: Raw, path: string): IconSpec {
  const layer = Array.isArray(p.layers) ? (p.layers as Raw[])[0]! : p;
  if (!layer || typeof layer.filename !== 'string' || !layer.filename.endsWith('.png')) {
    throw new KitError(`icon ${path}: the sprite has no filename this library reads`);
  }
  let size: number;
  let height: number | undefined;
  if (Array.isArray(layer.size) && layer.size.length === 2) {
    size = Number(layer.size[0]);
    const h = Number(layer.size[1]);
    if (h !== size) height = h;
  } else if (layer.size !== undefined) {
    size = Number(layer.size);
  } else {
    size = Number(layer.width ?? 64);
    if (layer.height !== undefined && Number(layer.height) !== size) height = Number(layer.height);
  }
  if (!Number.isFinite(size) || size <= 0 || (height !== undefined && (!Number.isFinite(height) || height <= 0))) {
    throw new KitError(`icon ${path}: invalid sprite dimensions`);
  }
  const pos = Array.isArray(layer.position)
    ? ([Number(layer.position[0] ?? 0), Number(layer.position[1] ?? 0)] as [number, number])
    : layer.x !== undefined || layer.y !== undefined
      ? ([Number(layer.x ?? 0), Number(layer.y ?? 0)] as [number, number])
      : undefined;
  return {
    layers: [{
      file: layer.filename as GamePath,
      size,
      ...(height !== undefined ? { height } : {}),
      ...(pos ? { position: pos } : {}),
      ...(p.invert_colors === true ? { invert: true } : {}),
    }],
  };
}

/** Discovers all icon sprite paths present in a Factorio data-raw dump for the given categories. */
export function discoverIcons(raw: Raw, categories: readonly IconCategory[]): string[] {
  const found = new Set<string>();
  const cats = new Set(categories);

  if (cats.has('item')) {
    for (const table of Object.values(raw)) {
      if (!table || typeof table !== 'object') continue;
      for (const p of Object.values(table as Raw) as Raw[]) {
        if (p && ITEMISH(p) && hasIconData(p) && typeof p.name === 'string') {
          found.add(`item/${p.name}`);
        }
      }
    }
  }

  for (const cat of ['fluid', 'virtual-signal', 'recipe', 'technology', 'item-group', 'quality', 'tile'] as const) {
    if (!cats.has(cat)) continue;
    const table = raw[cat] as Raw | undefined;
    if (!table || typeof table !== 'object') continue;
    for (const p of Object.values(table) as Raw[]) {
      if (p && hasIconData(p) && typeof p.name === 'string') found.add(`${cat}/${p.name}`);
    }
  }

  if (cats.has('space-location')) {
    for (const t of ['space-location', 'planet'] as const) {
      const table = raw[t] as Raw | undefined;
      if (!table || typeof table !== 'object') continue;
      for (const p of Object.values(table) as Raw[]) {
        if (p && hasIconData(p) && typeof p.name === 'string') found.add(`space-location/${p.name}`);
      }
    }
  }

  if (cats.has('utility')) {
    const util = ((raw['utility-sprites'] as Raw | undefined)?.default ?? {}) as Raw;
    for (const [name, entry] of Object.entries(util)) {
      if (entry && typeof entry === 'object' && name !== 'type' && name !== 'name') {
        found.add(`utility/${name}`);
      }
    }
  }

  if (cats.has('entity')) {
    for (const [type, table] of Object.entries(raw)) {
      if (NON_ENTITY_TYPES.has(type) || !table || typeof table !== 'object') continue;
      for (const p of Object.values(table as Raw) as Raw[]) {
        if (p && !ITEMISH(p) && hasIconData(p) && typeof p.name === 'string') {
          found.add(`entity/${p.name}`);
        }
      }
    }
  }

  return [...found].sort(compareStrings);
}

/** Where a game path's file is on disk. */
export function locate(path: string, dataDir: string, mods: Record<string, string>): string {
  const m = /^__([a-z0-9_-]+)__\/(.+)$/.exec(path);
  if (!m) throw new KitError(`${path} is not a game path`);
  const root = resolve(mods[m[1]!] ?? join(dataDir, m[1]!));
  const p = resolve(root, m[2]!);
  const rel = relative(root, p);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) {
    throw new KitError(`${path} escapes mod root`);
  }
  if (!existsSync(p)) throw new KitError(`${path}: no file at ${p}`);
  return p;
}

export function extractSets(o: ExtractOptions): { theirs: ExtractSet; ours: ExtractSet; files: Set<string>; families: Record<string, GamePath> } {
  const builtins = builtinMods(o.dataDir);
  const hasMods = Object.keys(o.mods).length > 0;
  const theirsRaw = dump(o, {}, 'theirs');
  const oursRaw = hasMods ? dump(o, o.mods, 'ours') : theirsRaw;

  const resolveSet = (raw: Raw, mods: string[], explicitIcons: string[], optionalIcons: string[]): ExtractSet => {
    const out: Record<string, IconSpec> = {};
    for (const i of [...explicitIcons].sort(compareStrings)) {
      out[i] = resolveIcon(raw, i);
    }
    for (const i of [...optionalIcons].sort(compareStrings)) {
      if (out[i]) continue;
      try {
        const spec = resolveIcon(raw, i);
        // Verify every referenced file exists on disk so broken/virtual prototypes don't abort --all-icons.
        for (const l of spec.layers) locate(l.file, o.dataDir, o.mods);
        out[i] = spec;
      } catch {
        // Skip prototypes whose icon cannot be resolved to a valid PNG.
      }
    }
    return { mods, gui_style: guiStyle(raw), fonts: (raw.font ?? {}) as ExtractSet['fonts'], icons: out };
  };

  const theirs = resolveSet(theirsRaw, builtins, [], []);
  const grouped = (o.iconSubgroups ?? []).length
    ? Object.values(oursRaw)
        .flatMap((t) => Object.values((t ?? {}) as Raw) as Raw[])
        .filter((p) => p && ITEMISH(p) && (o.iconSubgroups ?? []).includes(String(p.subgroup)))
        .map((p) => `item/${String(p.name)}`)
    : [];
  const discovered = o.allIcons
    ? discoverIcons(oursRaw, o.allIcons === true ? DEFAULT_ICON_CATEGORIES : o.allIcons)
    : [];
  const ours = resolveSet(
    oursRaw,
    [...builtins, ...Object.keys(o.mods)].sort(compareStrings),
    o.icons,
    [...new Set([...grouped, ...discovered])],
  );
  const localePath = join(o.dataDir, 'core', 'locale', o.locale ?? 'en', 'info.json');
  const fontTable = ((JSON.parse(readFileSync(localePath, 'utf8')) as Raw).font ?? {}) as Record<string, string[]>;
  const families: Record<string, GamePath> = {};
  for (const name of Object.keys(fontTable).sort(compareStrings)) if (fontTable[name]?.[0]) families[name] = fontTable[name]![0] as GamePath;
  const files = new Set<string>();
  filenames(ours.gui_style, files);
  files.add(String((oursRaw['gui-style'] as Raw).default && ((oursRaw['gui-style'] as Raw).default as Raw).default_tileset));
  const used = new Set(Object.values(ours.fonts).map((f) => String(f.from)));
  for (const fam of used) if (families[fam]) files.add(families[fam]!);
  for (const spec of Object.values(ours.icons)) for (const l of spec.layers) files.add(l.file);
  return { theirs, ours, files, families };
}

/** Runs the stage: the files to write (manifest.json, theirs.json, ours.json, files/...). */
export function extract(o: ExtractOptions, key: string, inputs: Record<string, string>): { files: Files; manifest: ExtractManifest } {
  const { theirs, ours, files: paths, families } = extractSets(o);
  const out: Files = new Map();
  const theirsJson = canonicalJson(theirs);
  const oursJson = canonicalJson(ours);
  out.set('theirs.json', theirsJson);
  out.set('ours.json', oursJson);
  const files: ExtractManifest['files'] = {};
  for (const gp of [...paths].sort(compareStrings)) {
    const bytes = readFileSync(locate(gp, o.dataDir, o.mods));
    const rel = `files/${gp.replace(/^__([a-z0-9_-]+)__\//, '$1/')}`;
    out.set(rel, bytes);
    files[gp] = { path: rel, sha256: sha256(bytes), bytes: bytes.length };
  }
  const manifest: ExtractManifest = {
    schema: schemaTag('extract-manifest', 1),
    made_from: {
      game_version: gameVersion(o.dataDir),
      mods: ours.mods,
      inputs: { ...inputs, 'theirs.json': sha256(theirsJson), 'ours.json': sha256(oursJson) } as ExtractManifest['made_from']['inputs'],
      library_version: LIBRARY_VERSION,
    },
    key: key as ExtractManifest['key'],
    sets: { theirs: 'theirs.json', ours: 'ours.json' },
    families,
    files: files as ExtractManifest['files'],
  };
  out.set('manifest.json', canonicalJson(manifest));
  return { files: out, manifest };
}
