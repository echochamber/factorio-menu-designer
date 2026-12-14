// Runs the stages. Each reads earlier stages' outputs, is keyed by a hash of their hashes, its options and the
// library version, and writes nothing (`unchanged`) when its key matches its last output.
import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { alarmOf, buildReport } from './check.js';
import { compileKit } from './compile.js';
import { type ExtractOptions, extract, extractKey, gameVersion, locate } from './extract.js';
import type { GamePath } from './brand.js';
import { canonicalJson, codeHash, compareStrings, hashValue, sha256 } from './json.js';
import { normaliseFonts, normaliseStyles } from './normalise.js';
import { type IconMode, type PackPage, anchorSamples, describeFiles, pack, sampleId } from './pack.js';
import { pageKey, renderParityPage } from './parity-page.js';
import {
  type CompiledKit, type ExtractManifest, type ExtractSet, LIBRARY_VERSION, type NormalisedStyles, type PackManifest, type ParityReport,
  ExtractSet as ExtractSetSchema, jsonSchemas, readOutput, schemaTag,
} from './schemas.js';
import { type Files, KitError, STAGES, type StageName, type StageResult, lastKey, replaceDir, replaceFiles } from './stage.js';
import { KNOWN_GAME_VERSIONS } from './style-types.js';

export interface KitConfig {
  extract: ExtractOptions;
  /** Which styles are ours: those whose name starts with `prefix` and are not the game's. */
  ours: { prefix: string };
  /** The extract cache: one directory per game version under it. Never committed. */
  cacheDir: string;
  /** The pack's directory (kit.css, atlas.png, icons.png, pack.json, parity.json, parity.html, the pages). */
  packDir: string;
  /** Pages written with kit.css inline. */
  pages: PackPage[];
  /** How icons are packed: 'inline' (data URI sheet in kit.css, default) or 'external' (individual PNGs + icons.css). */
  iconMode?: IconMode;
  /** The previous parity report (main's), as text, or null when there is none. */
  previousReport: () => string | null;
  /** Shown in the check line for the report (a repo-relative path). */
  displayRoot?: string;
}

const size = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

class Run {
  readonly version;
  readonly dir;
  constructor(readonly config: KitConfig, readonly force: boolean) {
    this.version = gameVersion(config.extract.dataDir);
    this.dir = join(config.cacheDir, this.version);
  }
  path(stage: 'extract' | 'normalise' | 'compile', file: string) {
    return join(this.dir, stage, file);
  }
  read(stage: 'extract' | 'normalise' | 'compile', file: string): string {
    const p = this.path(stage, file);
    if (!existsSync(p)) throw new KitError(`no ${stage} output (${p}): run \`pnpm kit ${stage}\` first`);
    return readFileSync(p, 'utf8');
  }
  fresh(manifest: string, key: string): boolean {
    return !this.force && lastKey(manifest) === key;
  }
  show(p: string): string {
    return this.config.displayRoot ? relative(this.config.displayRoot, p) : p;
  }

  extract(): StageResult {
    const o = this.config.extract;
    const { key, inputs } = extractKey(o);
    const manifestPath = this.path('extract', 'manifest.json');
    const before = existsSync(manifestPath) ? readOutput('extract-manifest', readFileSync(manifestPath, 'utf8')) : null;
    const note = KNOWN_GAME_VERSIONS.includes(this.version)
      ? ''
      : `; game ${this.version} is new to factorio-ui-kit: read the unknown properties in the report, then add it to KNOWN_GAME_VERSIONS`;
    if (this.fresh(manifestPath, key)) return { stage: 'extract', status: 'unchanged', detail: describeExtract(before!) + note };
    const { files, manifest } = extract(o, key, inputs);
    replaceDir(join(this.dir, 'extract'), files);
    const changed = before ? changedFiles(before.files, manifest.files) : [];
    const tail = changed.length ? `; changed: ${changed.slice(0, 3).join(', ')}${changed.length > 3 ? ', ...' : ''}` : '';
    return { stage: 'extract', status: 'wrote', detail: describeExtract(manifest) + tail + note };
  }

  normalise(): StageResult {
    const manifestText = this.read('extract', 'manifest.json');
    const manifest = readOutput('extract-manifest', manifestText);
    const inputs = { 'extract/manifest.json': sha256(manifestText) };
    const key = hashValue({ inputs, ours: this.config.ours, library: LIBRARY_VERSION, code: codeHash() });
    const out = this.path('normalise', 'styles.json');
    let norm: NormalisedStyles;
    let status: StageResult['status'] = 'unchanged';
    if (this.fresh(out, key)) norm = readOutput('normalised-styles', readFileSync(out, 'utf8'));
    else {
      const theirs = ExtractSetSchema.parse(JSON.parse(this.read('extract', manifest.sets.theirs)));
      const ours = ExtractSetSchema.parse(JSON.parse(this.read('extract', manifest.sets.ours)));
      const { styles } = normaliseStyles(theirs, ours, this.config.ours);
      norm = {
        schema: schemaTag('normalised-styles', 1),
        made_from: { game_version: manifest.made_from.game_version, mods: ours.mods, inputs: inputs as never, library_version: LIBRARY_VERSION },
        key: key as NormalisedStyles['key'],
        styles,
        fonts: normaliseFonts(ours, manifest.families),
      };
      replaceDir(join(this.dir, 'normalise'), new Map([['styles.json', canonicalJson(norm)]]));
      status = 'wrote';
    }
    const all = Object.values(norm.styles);
    const n = (o: string) => all.filter((s) => s.origin === o).length;
    const unknown = [...new Set(all.flatMap((s) => [...s.unknown, ...Object.keys(s.invalid)].map((p) => `${s.type}.${p}`)))].sort(compareStrings);
    const other = n('other') ? `, ${n('other')} other` : '';
    const list = unknown.length ? ` (${unknown.slice(0, 3).join(', ')}${unknown.length > 3 ? ', ...' : ''})` : '';
    return { stage: 'normalise', status, detail: `${n('theirs')} theirs, ${n('ours')} ours${other}; ${unknown.length} unknown properties${list}` };
  }

  compile(): StageResult {
    const text = this.read('normalise', 'styles.json');
    const norm = readOutput('normalised-styles', text);
    const manifestText = this.read('extract', 'manifest.json');
    const manifest = readOutput('extract-manifest', manifestText);
    const inputs = { 'normalise/styles.json': sha256(text) };
    const key = hashValue({ inputs, library: LIBRARY_VERSION, code: codeHash() });
    const out = this.path('compile', 'kit.json');
    let kit: CompiledKit;
    let status: StageResult['status'] = 'unchanged';
    if (this.fresh(out, key)) kit = readOutput('compiled-kit', readFileSync(out, 'utf8'));
    else {
      const ours = ExtractSetSchema.parse(JSON.parse(this.read('extract', manifest.sets.ours)));
      const tileset = String(ours.gui_style.default_tileset ?? '__core__/graphics/gui-new.png') as GamePath;
      const defaultScale = typeof ours.gui_style.default_sprite_scale === 'number' ? ours.gui_style.default_sprite_scale : 0.5;
      kit = {
        schema: schemaTag('compiled-kit', 1),
        made_from: { ...norm.made_from, inputs: inputs as never },
        key: key as CompiledKit['key'],
        ...compileKit(norm, tileset, defaultScale),
      };
      replaceDir(join(this.dir, 'compile'), new Map([['kit.json', canonicalJson(kit)]]));
      status = 'wrote';
    }
    const cls = Object.values(kit.classes);
    const count = (o: string, s: string) => cls.filter((c) => c.origin === o && c.status === s).length;
    const ours = cls.filter((c) => c.origin === 'ours').length;
    return {
      stage: 'compile',
      status,
      detail: `${cls.length} classes; ours ${count('ours', 'full')}/${ours} full; theirs ${count('theirs', 'full')} full, ${count('theirs', 'partial')} partial, ${count('theirs', 'no-adapter')} no adapter`,
    };
  }

  pack(): StageResult {
    const kitText = this.read('compile', 'kit.json');
    const manifestText = this.read('extract', 'manifest.json');
    const iconMode: IconMode = this.config.iconMode ?? 'inline';
    const inputs = { 'compile/kit.json': sha256(kitText), 'extract/manifest.json': sha256(manifestText), pages: hashValue(this.config.pages), iconMode: hashValue(iconMode) };
    const key = hashValue({ inputs, library: LIBRARY_VERSION, code: codeHash() });
    const out = join(this.config.packDir, 'pack.json');
    let manifest: PackManifest;
    let status: StageResult['status'] = 'unchanged';
    if (this.fresh(out, key)) manifest = readOutput('pack-manifest', readFileSync(out, 'utf8'));
    else {
      const compiled = readOutput('compiled-kit', kitText);
      const extractManifest = readOutput('extract-manifest', manifestText);
      const ours = ExtractSetSchema.parse(JSON.parse(this.read('extract', extractManifest.sets.ours)));
      const { files, parts } = pack({ compiled, extract: extractManifest, extractDir: join(this.dir, 'extract'), ours, pages: this.config.pages, iconMode });
      for (const [name, schema] of Object.entries(jsonSchemas())) files.set(`schemas/${name}.schema.json`, canonicalJson(schema));
      manifest = {
        schema: schemaTag('pack-manifest', 1),
        made_from: { ...compiled.made_from, inputs: inputs as never },
        key: key as PackManifest['key'],
        files: describeFiles(files),
        ...parts,
      };
      const before = existsSync(out) ? Object.keys(readOutput('pack-manifest', readFileSync(out, 'utf8')).files) : [];
      files.set('pack.json', canonicalJson(manifest));
      replaceFiles(this.config.packDir, files, [...before, 'pack.json']);
      status = 'wrote';
    }
    const f = manifest.files;
    const fonts = Object.values(manifest.fonts).reduce((a, b) => a + b.bytes, 0);
    const iconBytes = iconMode === 'external'
      ? Object.entries(f).filter(([k]) => k.startsWith('icons/')).reduce((a, [, v]) => a + v.bytes, 0)
      : (f['icons.png']?.bytes ?? 0);
    return {
      stage: 'pack',
      status,
      detail: `atlas ${size(f['atlas.png']?.bytes ?? 0)}, icons ${size(iconBytes)} (${Object.keys(manifest.icons).length}, ${iconMode}), fonts ${size(fonts)}, kit.css ${size(f['kit.css']?.bytes ?? 0)}`,
    };
  }

  check(): StageResult {
    const stale = this.stale();
    if (stale) return { stage: 'check', status: 'failed', detail: stale, alarm: true };
    const normText = this.read('normalise', 'styles.json');
    const kitText = this.read('compile', 'kit.json');
    const manifestText = this.read('extract', 'manifest.json');
    const packPath = join(this.config.packDir, 'pack.json');
    if (!existsSync(packPath)) throw new KitError(`no pack (${packPath}): run \`pnpm kit pack\` first`);
    const packText = readFileSync(packPath, 'utf8');
    const prevText = this.config.previousReport();
    const previous = prevText ? readOutput('parity-report', prevText) : null;
    const inputs = {
      'normalise/styles.json': sha256(normText),
      'compile/kit.json': sha256(kitText),
      'pack.json': sha256(packText),
      ...(prevText ? { previous: sha256(prevText) } : {}),
    };
    const key = hashValue({ inputs, library: LIBRARY_VERSION, code: codeHash() });
    const out = join(this.config.packDir, 'parity.json');
    let report: ParityReport;
    let status: StageResult['status'] = 'unchanged';
    if (this.fresh(out, key)) report = readOutput('parity-report', readFileSync(out, 'utf8'));
    else {
      const norm = readOutput('normalised-styles', normText);
      const compiled = readOutput('compiled-kit', kitText);
      report = {
        schema: schemaTag('parity-report', 1),
        made_from: { ...norm.made_from, inputs: inputs as never },
        key: key as ParityReport['key'],
        ...buildReport(norm, compiled, readOutput('extract-manifest', manifestText), previous),
      };
      replaceFiles(this.config.packDir, new Map([['parity.json', canonicalJson(report)]]), ['parity.json']);
      status = 'wrote';
    }
    const s = report.summary;
    const since = !report.previous
      ? 'no previous report'
      : s.changes.added + s.changes.removed + s.changes.changed + s.files_changed === 0
        ? 'nothing changed since the last report'
        : `since the last report: ${s.changes.added} styles added, ${s.changes.removed} removed, ${s.changes.changed} changed${report.files_changed.length ? `; files changed: ${report.files_changed.slice(0, 3).join(', ')}${report.files_changed.length > 3 ? ', ...' : ''}` : ''}`;
    const alarm = alarmOf(report);
    return {
      stage: 'check',
      status,
      detail: `${since}; ${s.properties_without_adapter} properties without an adapter${alarm ? `; ALARM: ${alarm}` : ''}; see ${this.show(out)}`,
      alarm: alarm !== null,
    };
  }

  page(): StageResult {
    const reportPath = join(this.config.packDir, 'parity.json');
    if (!existsSync(reportPath)) throw new KitError(`no parity report (${reportPath}): run \`pnpm kit check\` first`);
    const reportText = readFileSync(reportPath, 'utf8');
    const report = readOutput('parity-report', reportText);
    // The report it was compared with, for what each style was before: only the very one it names.
    let previous: ParityReport | null = null;
    if (report.previous) {
      const prevText = this.config.previousReport();
      const parsed = prevText ? readOutput('parity-report', prevText) : null;
      if (parsed && hashValue(parsed) === report.previous.sha256) previous = parsed;
    }
    const inputs = {
      'parity.json': sha256(reportText),
      pages: hashValue(this.config.pages),
      ...(previous ? { previous: report.previous!.sha256 } : {}),
    };
    const key = hashValue({ inputs, library: LIBRARY_VERSION, code: codeHash() });
    const out = join(this.config.packDir, 'parity.html');
    const before = existsSync(out) ? pageKey(readFileSync(out, 'utf8')) : null;
    let status: StageResult['status'] = 'unchanged';
    if (this.force || before !== key) {
      // The samples' addresses, as pack gave them to the pages it wrote: the first page (by name) with one wins.
      const styles = new Set(Object.entries(report.styles).filter(([, s]) => s.changed?.kind !== 'removed').map(([n]) => n));
      const samples: Record<string, string> = {};
      const pages = [...this.config.pages].sort((a, b) => compareStrings(a.name, b.name));
      for (const p of pages) for (const n of anchorSamples(p.body, styles).anchored) samples[n] ??= `${p.name}#${sampleId(n)}`;
      const html = renderParityPage({ report, previous, samples, gallery: pages[0]?.name ?? null, key });
      replaceFiles(this.config.packDir, new Map([['parity.html', html]]), ['parity.html']);
      status = 'wrote';
    }
    const t = report.summary.theirs;
    const all = t.full + t.partial + t.no_adapter;
    return { stage: 'page', status, detail: `${all ? Math.round((t.full / all) * 100) : 0}% of the game's styles in full${previous ? ', with the previous report' : ''}; see ${this.show(out)}` };
  }

  /** Whether the extract is behind the game or our mods' files, naming what changed; null when it is current. */
  stale(): string | null {
    const manifestPath = this.path('extract', 'manifest.json');
    if (!existsSync(manifestPath)) return `no extract for game ${this.version}: run \`pnpm kit all\``;
    const manifest = readOutput('extract-manifest', readFileSync(manifestPath, 'utf8'));
    const { key, inputs } = extractKey(this.config.extract);
    if (manifest.key === key) return null;
    const files: string[] = [];
    for (const [gp, entry] of Object.entries(manifest.files)) {
      let now: string | null = null;
      try {
        now = sha256(readFileSync(locate(gp as GamePath, this.config.extract.dataDir, this.config.extract.mods)));
      } catch {
        now = null;
      }
      if (now !== entry.sha256) files.push(gp);
    }
    const why = files.length
      ? `${files.sort(compareStrings).slice(0, 3).join(', ')}${files.length > 3 ? ', ...' : ''} changed`
      : Object.keys(inputs).filter((k) => manifest.made_from.inputs[k] !== inputs[k]).join(', ') + ' changed';
    return `the pack is stale: ${why}; run \`pnpm kit all\``;
  }
}

function describeExtract(m: ExtractManifest): string {
  return `game ${m.made_from.game_version}, ${m.made_from.mods.join('+')}, ${Object.keys(m.files).length} files`;
}

function changedFiles(a: ExtractManifest['files'], b: ExtractManifest['files']): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k]?.sha256 !== b[k]?.sha256).sort(compareStrings);
}

/** Runs `stages` in order; a failure stops the run and is the last result. */
export function runKit(config: KitConfig, stages: StageName[], { force = false } = {}): StageResult[] {
  const results: StageResult[] = [];
  let run: Run;
  try {
    run = new Run(config, force);
  } catch (e) {
    return [{ stage: stages[0] ?? 'extract', status: 'failed', detail: (e as Error).message }];
  }
  for (const stage of STAGES.filter((s) => stages.includes(s))) {
    try {
      results.push(run[stage]());
    } catch (e) {
      const msg = e instanceof KitError ? e.message : `${(e as Error).message}`;
      results.push({ stage, status: 'failed', detail: msg });
      break;
    }
  }
  return results;
}

export type { ExtractSet, Files };
