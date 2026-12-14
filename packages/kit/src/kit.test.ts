import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileKit } from './compile.js';
import { discoverIcons, locate } from './extract.js';
import { readLayer } from './graphical-set.js';
import { findPackLeaks } from './guard.js';
import { type KitConfig, runKit } from './kit.js';
import { normaliseStyles } from './normalise.js';
import { SheetCache, cutSprite } from './pack.js';
import { blank, decodePng, encodePng } from './png.js';
import { type ExtractSet, jsonSchemas, readOutput } from './schemas.js';
import { main } from './cli.js';
import { pageKey, renderParityPage } from './parity-page.js';

const tmp = (label: string) => mkdtempSync(join(tmpdir(), `ui-kit-${label}-`));

function checker(w: number, h: number, seed: number): Uint8Array {
  const img = blank(w, h);
  for (let i = 0; i < w * h; i++) {
    img.data[i * 4] = (i * 7 + seed) & 255;
    img.data[i * 4 + 1] = (i * 13) & 255;
    img.data[i * 4 + 2] = (i * 29 + seed) & 255;
    img.data[i * 4 + 3] = i % 5 === 0 ? 128 : 255;
  }
  return encodePng(img);
}

const THEIRS_STYLES = {
  type: 'gui-style',
  name: 'default',
  default_tileset: '__core__/graphics/gui-new.png',
  button: {
    type: 'button_style',
    font: 'default',
    padding: 4,
    minimal_width: 108,
    default_font_color: {},
    default_graphical_set: {
      base: { position: [0, 0], corner_size: 8 },
      shadow: { position: [17, 0], corner_size: 8, tint: [15, 7, 3, 100], scale: 0.5, draw_type: 'outer' },
    },
    hovered_graphical_set: {
      base: { position: [34, 0], corner_size: 8 },
      shadow: { position: [17, 0], corner_size: 8, scale: 0.5, draw_type: 'outer' },
      glow: { position: [17, 0], corner_size: 8, tint: [225, 177, 106, 255], scale: 0.5, draw_type: 'outer' },
    },
    left_click_sound: '__core__/sound/gui-click.ogg',
  },
  green_button: { type: 'button_style', parent: 'button', default_graphical_set: { base: { position: [0, 17], corner_size: 8 } } },
  label: { type: 'label_style', font: 'default', font_color: [1, 1, 1], single_line: true },
  green_label: { type: 'label_style', font_color: [0, 1, 0] },
  horizontal_flow: { type: 'horizontal_flow_style', horizontal_spacing: 4 },
  camera: { type: 'camera_style', graphical_set: {} },
};

const OURS_EXTRA = {
  my_ui_main_button: { type: 'button_style', parent: 'green_button', minimal_width: 108, padding: 0, left_padding: 8 },
  my_ui_line_flow: { type: 'horizontal_flow_style', parent: 'horizontal_flow', horizontal_spacing: 8, vertical_align: 'center' },
};

interface Fixture {
  data: string;
  mod: string;
  config: (cache: string, packDir: string, previous?: () => string | null) => KitConfig;
  runs: { count: number };
}

function fixture(extraOurs: Record<string, unknown> = {}): Fixture {
  const root = tmp('fixture');
  const data = join(root, 'data');
  for (const d of ['base', 'core/graphics', 'core/fonts', 'core/locale/en', 'space-age']) mkdirSync(join(data, d), { recursive: true });
  writeFileSync(join(data, 'base/info.json'), JSON.stringify({ name: 'base', version: '2.1.25' }));
  writeFileSync(join(data, 'space-age/info.json'), JSON.stringify({ name: 'space-age', version: '2.1.25' }));
  writeFileSync(join(data, 'core/graphics/gui-new.png'), checker(64, 40, 1));
  writeFileSync(join(data, 'core/fonts/Fake-Regular.ttf'), 'not really a font');
  writeFileSync(join(data, 'core/locale/en/info.json'), JSON.stringify({ font: { default: ['__core__/fonts/Fake-Regular.ttf'] } }));
  const mod = join(root, 'our-mod');
  mkdirSync(join(mod, 'graphics'), { recursive: true });
  writeFileSync(join(mod, 'data.lua'), '-- styles');
  writeFileSync(join(mod, 'graphics/good.png'), checker(64, 64, 2));
  const runs = { count: 0 };
  const run = (args: string[], wd: string) => {
    runs.count++;
    const modDir = args[args.indexOf('--mod-directory') + 1]!;
    const ours = readdirSync(modDir).length > 0;
    const dump = {
      'gui-style': { default: { ...THEIRS_STYLES, ...(ours ? { ...OURS_EXTRA, ...extraOurs } : {}) } },
      font: { default: { type: 'font', name: 'default', from: 'default', size: 14 } },
      item: ours ? { 'our-good': { type: 'item', name: 'our-good', icon: '__our-mod__/graphics/good.png', icon_size: 64, stack_size: 50, subgroup: 'goods' } } : {},
    };
    mkdirSync(join(wd, 'script-output'), { recursive: true });
    writeFileSync(join(wd, 'script-output', 'data-raw-dump.json'), JSON.stringify(dump));
  };
  return {
    data,
    mod,
    runs,
    config: (cache, packDir, previous = () => null) => ({
      extract: { dataDir: data, run, mods: { 'our-mod': mod }, icons: [], iconSubgroups: ['goods'], scratchDir: join(cache, 'scratch') },
      ours: { prefix: 'my_ui_' },
      cacheDir: cache,
      packDir,
      pages: [{ name: 'gallery.html', title: 'Gallery', body: '<div class="button">Accept</div>' }],
      previousReport: previous,
    }),
  };
}

function readTree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out[relative(dir, p)] = readFileSync(p).toString('base64');
    }
  };
  walk(dir);
  return out;
}

describe('png', () => {
  it('reads back what it writes, and writes the same bytes each time', () => {
    const bytes = checker(9, 5, 3);
    const img = decodePng(bytes);
    expect(img.width).toBe(9);
    expect(Buffer.from(encodePng(img)).equals(Buffer.from(bytes))).toBe(true);
  });
});

describe('normalise', () => {
  const set = (gui_style: Record<string, unknown>): ExtractSet => ({ mods: [], gui_style, fonts: {}, icons: {} });
  it('folds parents, a style with none takes its type default, a shorthand replaces what it covers', () => {
    const table = {
      ...THEIRS_STYLES,
      tool: { type: 'button_style', padding: 2 },
      my_ui_x: { type: 'button_style', parent: 'my_ui_y', top_padding: 1 },
      my_ui_y: { type: 'button_style', parent: 'tool', size: 40, brand_new_property: 3 },
      my_ui_bad: { type: 'label_style', single_line: 'yes' },
    };
    const { styles } = normaliseStyles(set(THEIRS_STYLES), set(table), { prefix: 'my_ui_' });
    const x = styles['my_ui_x' as never]!;
    expect(x.parents).toEqual(['my_ui_y', 'tool', 'button']);
    expect(x.origin).toBe('ours');
    expect(x.properties.padding).toBe(2);
    expect(x.properties.top_padding).toBe(1);
    expect(x.properties.minimal_width).toBeUndefined(); // size replaced the button's minimal_width
    expect(x.unknown).toEqual(['brand_new_property']);
    expect(styles['green_label' as never]!.properties.font).toBe('default'); // from label, its type default
    expect(styles['my_ui_bad' as never]!.invalid.single_line).toBeTruthy();
    expect(styles['tool' as never]!.origin).toBe('other');
  });
});

describe('compile', () => {
  it('marks a style full, partial (a property with no adapter) or no-adapter (a type it does not draw)', () => {
    const table = { ...THEIRS_STYLES, my_ui_odd: { type: 'button_style', parent: 'button', brand_new_property: 1 } };
    const s = { mods: [], gui_style: table, fonts: { default: { from: 'default', size: 14 } }, icons: {} };
    const { styles } = normaliseStyles(s, s, { prefix: 'my_ui_' });
    const kit = compileKit({ styles, fonts: { default: { family: 'default', size: 14, file: null } } }, '__core__/graphics/gui-new.png' as never);
    expect(kit.classes['button' as never]!.status).toBe('full');
    expect(kit.classes['my_ui_odd' as never]!.status).toBe('partial');
    expect(kit.classes['my_ui_odd' as never]!.missed).toEqual(['brand_new_property']);
    expect(kit.classes['camera' as never]!.status).toBe('no-adapter');
    expect(kit.css).toContain('.button:hover, .button.hovered');
  });
});

describe('the stages', () => {
  it('run twice give byte-identical files, and the second run writes nothing and opens no game', () => {
    const f = fixture();
    const a = tmp('a');
    const first = runKit(f.config(join(a, 'cache'), join(a, 'pack')), ['extract', 'normalise', 'compile', 'pack', 'check']);
    expect(first.map((r) => r.status)).toEqual(['wrote', 'wrote', 'wrote', 'wrote', 'wrote']);
    expect(f.runs.count).toBe(2);
    const again = runKit(f.config(join(a, 'cache'), join(a, 'pack')), ['extract', 'normalise', 'compile', 'pack', 'check']);
    expect(again.map((r) => r.status)).toEqual(['unchanged', 'unchanged', 'unchanged', 'unchanged', 'unchanged']);
    expect(f.runs.count).toBe(2);
    // A fresh cache and pack from the same inputs: the same bytes.
    const b = tmp('b');
    runKit(f.config(join(b, 'cache'), join(b, 'pack')), ['extract', 'normalise', 'compile', 'pack', 'check']);
    expect(readTree(join(b, 'pack'))).toEqual(readTree(join(a, 'pack')));
    const pack = readOutput('pack-manifest', readFileSync(join(a, 'pack', 'pack.json'), 'utf8'));
    expect(Object.keys(pack.icons)).toEqual(['item/our-good']);
    expect(pack.styles?.button).toEqual({ type: 'button_style', status: 'full' });
    expect(pack.styles?.camera).toEqual({ type: 'camera_style', status: 'no-adapter' });
    expect(readFileSync(join(a, 'pack', 'gallery.html'), 'utf8')).toContain('--fui-s-');
  });

  it('names a changed sprite of ours: check calls the pack stale, then the next run re-extracts it', () => {
    const f = fixture();
    const a = tmp('stale');
    const config = f.config(join(a, 'cache'), join(a, 'pack'));
    runKit(config, ['extract', 'normalise', 'compile', 'pack', 'check']);
    writeFileSync(join(f.mod, 'graphics/good.png'), checker(64, 64, 9));
    const check = runKit(config, ['check']);
    expect(check[0]!.status).toBe('failed');
    expect(check[0]!.detail).toContain('__our-mod__/graphics/good.png');
    const all = runKit(config, ['extract', 'normalise', 'compile', 'pack', 'check']);
    expect(all[0]!.detail).toContain('changed: __our-mod__/graphics/good.png');
    expect(all[3]!.status).toBe('wrote');
  });

  it('compares with the previous report and raises the alarm', () => {
    const base = fixture();
    const a = tmp('prev');
    runKit(base.config(join(a, 'cache'), join(a, 'pack')), ['extract', 'normalise', 'compile', 'pack', 'check']);
    const previous = readFileSync(join(a, 'pack', 'parity.json'), 'utf8');
    // One of ours with a property no adapter draws, and a style of theirs gone: exit 1.
    const f = fixture({ my_ui_new: { type: 'label_style', parent: 'label', brand_new_property: 1 } });
    const b = tmp('next');
    const lines: string[] = [];
    const code = main([], f.config(join(b, 'cache'), join(b, 'pack'), () => previous), (l) => lines.push(l));
    expect(code).toBe(1);
    const report = readOutput('parity-report', readFileSync(join(b, 'pack', 'parity.json'), 'utf8'));
    expect(report.styles['my_ui_new' as never]!.changed).toEqual({ kind: 'added' });
    expect(report.unknown['label_style.brand_new_property']!.styles).toEqual(['my_ui_new']);
    expect(report.summary.ours.partial).toBe(1);
    expect(lines.find((l) => l.startsWith('check'))).toContain('ALARM');
    expect(lines[0]).toMatch(/^extract {4}wrote {7}game 2\.1\.25/);
  });

  it('says what to do when there is no game', () => {
    const lines: string[] = [];
    const a = tmp('nogame');
    const config = fixture().config(join(a, 'cache'), join(a, 'pack'));
    const code = main(['extract'], { ...config, extract: { ...config.extract, dataDir: join(a, 'nowhere') } }, (l) => lines.push(l));
    expect(code).toBe(1);
    expect(lines[0]).toContain('install Factorio or set FACTORIO_BIN');
  });
});

describe('the locked tab', () => {
  it('draws as the unselected tab with a grey label, and hovers as it does', () => {
    const table = {
      ...THEIRS_STYLES,
      tab: {
        type: 'tab_style', font: 'default', default_font_color: [1, 1, 1],
        default_graphical_set: { base: { position: [0, 0], corner_size: 8 } },
        hovered_graphical_set: { base: { position: [34, 0], corner_size: 8 } },
        disabled_graphical_set: { base: { position: [0, 17], corner_size: 8 } },
      },
    };
    const s = { mods: [], gui_style: table, fonts: { default: { from: 'default', size: 14 } }, icons: {} };
    const { styles } = normaliseStyles(s, s, { prefix: 'my_ui_' });
    const kit = compileKit({ styles, fonts: { default: { family: 'default', size: 14, file: null } } }, '__core__/graphics/gui-new.png' as never);
    const rule = (sel: string) => kit.css.split('\n').find((l) => l.startsWith(`${sel}{`)) ?? '';
    const image = (r: string) => /border-image:var\(--fui-s-(\w+)\)/.exec(r)?.[1];
    const locked = rule('.tab.locked');
    expect(locked).toContain('color:rgb(40 40 40)');
    expect(image(locked)).toBe(image(rule('.tab')));
    expect(image(locked)).not.toBe(image(rule('.tab:disabled, .tab.disabled')));
    const lines = kit.css.split('\n');
    expect(lines.findIndex((l) => l.startsWith('.tab.locked{'))).toBeGreaterThan(lines.findIndex((l) => l.startsWith('.tab:hover, .tab.hovered{')));
    // Hovered, it draws as the open tab hovered, and keeps its grey label.
    const hovered = rule('.tab.locked:hover, .tab.locked.hovered');
    expect(image(hovered)).toBe(image(rule('.tab:hover, .tab.hovered')));
    expect(hovered).toContain('color:rgb(40 40 40)');
    expect(lines.findIndex((l) => l.startsWith('.tab.locked:hover, .tab.locked.hovered{'))).toBeGreaterThan(lines.findIndex((l) => l.startsWith('.tab.locked{')));
    expect(kit.classes['tab' as never]!.status).toBe('full');
  });
});

describe('the parity page', () => {
  const ALL = ['extract', 'normalise', 'compile', 'pack', 'check', 'page'] as const;

  it('is written from parity.json, the same bytes from the same inputs, and nothing when they did not change', () => {
    const f = fixture();
    const a = tmp('page-a');
    const first = runKit(f.config(join(a, 'cache'), join(a, 'pack')), [...ALL]);
    expect(first.at(-1)).toMatchObject({ stage: 'page', status: 'wrote' });
    const html = readFileSync(join(a, 'pack', 'parity.html'), 'utf8');
    const again = runKit(f.config(join(a, 'cache'), join(a, 'pack')), ['page']);
    expect(again[0]!.status).toBe('unchanged');
    expect(readFileSync(join(a, 'pack', 'parity.html'), 'utf8')).toBe(html);
    expect(runKit(f.config(join(a, 'cache'), join(a, 'pack')), ['page'], { force: true })[0]!.status).toBe('wrote');
    expect(readFileSync(join(a, 'pack', 'parity.html'), 'utf8')).toBe(html);
    const b = tmp('page-b');
    runKit(f.config(join(b, 'cache'), join(b, 'pack')), [...ALL]);
    expect(readFileSync(join(b, 'pack', 'parity.html'), 'utf8')).toBe(html);
    expect(pageKey(html)).toMatch(/^[0-9a-f]{64}$/);
    // The report's numbers: theirs are button, green_button, label, green_label, horizontal_flow (full), slider (none).
    expect(html).toContain('<span class="n">83%</span>');
    expect(html).toContain('data-view="type:all"');
    expect(html).toContain('data-view="prop:missing"');
    expect(html).toMatch(/<details class="grp" data-prop="camera_style">/);
    // No previous report: no update strip and no changed views.
    expect(html).not.toContain('class="upd"');
    expect(html).not.toContain(':changed"');
    // A changed report: the page is written again.
    writeFileSync(join(a, 'pack', 'parity.json'), readFileSync(join(a, 'pack', 'parity.json'), 'utf8').replace('"status": "full"', '"status": "partial"'));
    expect(runKit(f.config(join(a, 'cache'), join(a, 'pack')), ['page'])[0]!.status).toBe('wrote');
  });

  it('links each style with a sample to its address in the gallery, and a style without one to nothing', () => {
    const f = fixture();
    const a = tmp('page-anchors');
    runKit(f.config(join(a, 'cache'), join(a, 'pack')), [...ALL]);
    const gallery = readFileSync(join(a, 'pack', 'gallery.html'), 'utf8');
    const html = readFileSync(join(a, 'pack', 'parity.html'), 'utf8');
    expect(gallery).toContain('<div id="style-button" class="button">Accept</div>');
    const links = [...html.matchAll(/href="gallery\.html#([^"]+)"/g)].map((x) => x[1]);
    expect(links).toEqual(['style-button']);
    for (const id of links) expect(gallery).toContain(`id="${id}"`);
    const card = (name: string) => html.slice(html.indexOf(`data-card="${name}"`), html.indexOf('</aside>', html.indexOf(`data-card="${name}"`)));
    expect(card('button')).toContain('See it in the gallery');
    expect(card('green_button')).not.toContain('See it in the gallery');
  });

  it('shows what changed since the previous report, from the previous report it names', () => {
    const base = fixture();
    const a = tmp('page-prev');
    runKit(base.config(join(a, 'cache'), join(a, 'pack')), [...ALL]);
    const previous = readFileSync(join(a, 'pack', 'parity.json'), 'utf8');
    const f = fixture({ my_ui_new: { type: 'label_style', parent: 'label', brand_new_property: 1 } });
    const b = tmp('page-next');
    const results = runKit(f.config(join(b, 'cache'), join(b, 'pack'), () => previous), [...ALL]);
    expect(results.at(-1)!.detail).toContain('with the previous report');
    const html = readFileSync(join(b, 'pack', 'parity.html'), 'utf8');
    expect(html).toContain('<b>Changed since the last report</b> <span>1 style added</span>');
    expect(html).toContain('data-view="type:changed"');
    expect(html).toMatch(/<span class="pill k">Added<\/span>.*my_ui_new.*misses brand_new_property/);
    // A previous report other than the one named: the page leaves out what it would have said from it.
    const other = runKit(f.config(join(b, 'cache'), join(b, 'pack'), () => previous.replace('"full": 5', '"full": 4')), ['page']);
    expect(other[0]!.detail).not.toContain('with the previous report');
  });

  it('names a game update, and what the game\'s styles were before', () => {
    const f = fixture();
    const a = tmp('page-update');
    runKit(f.config(join(a, 'cache'), join(a, 'pack')), [...ALL]);
    const report = readOutput('parity-report', readFileSync(join(a, 'pack', 'parity.json'), 'utf8'));
    const previous = {
      ...report,
      game: { ...report.game, version: '2.1.24' as never },
      styles: { ...report.styles, camera: { ...report.styles['camera' as never]!, status: 'full' as const } },
      summary: { ...report.summary, theirs: { full: 6, partial: 0, no_adapter: 0 } },
    };
    const updated = {
      ...report,
      previous: { game_version: '2.1.24' as never, sha256: report.key },
      styles: { ...report.styles, camera: { ...report.styles['camera' as never]!, changed: { kind: 'changed' as const, properties_added: ['graphical_set'] } } },
      summary: { ...report.summary, changes: { added: 0, removed: 0, changed: 1 } },
    };
    const html = renderParityPage({ report: updated, previous, samples: {}, gallery: null, key: 'ab' });
    expect(html).toContain('<b>Game updated to 2.1.25</b> <span>from 2.1.24 \u00b7 1 changed</span>');
    expect(html).toContain('<span class="was">was 100%</span>');
    expect(html).toContain('class="tick"');
    expect(html).toContain('<span class="d">\u22121</span>');
    expect(html).toContain('Changed since Factorio 2.1.24');
    expect(html).toContain('<span class="sub">was Full</span>');
    expect(html).toContain('New in 2.1.25 \u00b7 no adapter');
    expect(html).not.toContain('Open the gallery');
  });
});

describe('schemas', () => {
  it('export as JSON Schema, and a reader refuses an unknown major', () => {
    const s = jsonSchemas();
    expect(Object.keys(s).sort()).toEqual(['compiled-kit', 'extract-manifest', 'normalised-styles', 'pack-manifest', 'parity-report']);
    expect(() => readOutput('parity-report', JSON.stringify({ schema: 'factorio-ui-kit/parity-report@2' }))).toThrow(/newer/);
    expect(() => readOutput('parity-report', JSON.stringify({ schema: 'factorio-ui-kit/pack-manifest@1' }))).toThrow(/not a parity-report/);
  });
});

describe('findPackLeaks', () => {
  it('finds a file that names the pack, and a copy of one of its files', () => {
    const root = tmp('leak');
    mkdirSync(join(root, 'mod'));
    writeFileSync(join(root, 'mod', 'ok.lua'), 'return 1');
    writeFileSync(join(root, 'mod', 'bad.lua'), '-- see docs/ui/kit/kit.css');
    writeFileSync(join(root, 'mod', 'atlas.png'), 'x'.repeat(10));
    const leaks = findPackLeaks({ root, search: [join(root, 'mod')], names: ['docs/ui/kit'], packFiles: [{ name: 'atlas.png', bytes: 10 }] });
    expect(leaks).toEqual(['mod/atlas.png: a copy of the pack\'s atlas.png', 'mod/bad.lua: names docs/ui/kit']);
  });
});

describe('allIcons and external icon mode', () => {
  it('discovers icons across categories and skips non-icon entries', () => {
    const raw = {
      item: { 'iron-plate': { name: 'iron-plate', stack_size: 100, icon: '__base__/graphics/icons/iron-plate.png' } },
      fluid: { water: { name: 'water', icon: '__base__/graphics/icons/fluid/water.png' } },
      'virtual-signal': { 'signal-A': { name: 'signal-A', icon: '__base__/graphics/icons/signal/signal_A.png' } },
      planet: { nauvis: { name: 'nauvis', icon: '__base__/graphics/icons/nauvis.png' } },
      'assembling-machine': { 'assembling-machine-1': { name: 'assembling-machine-1', icon: '__base__/graphics/icons/assembling-machine-1.png' } },
      'utility-sprites': { default: { type: 'utility-sprites', name: 'default', close: { filename: '__core__/graphics/icons/close.png', size: 32 } } },
    };
    expect(discoverIcons(raw, ['item', 'fluid', 'virtual-signal', 'space-location', 'entity', 'utility'])).toEqual([
      'entity/assembling-machine-1',
      'fluid/water',
      'item/iron-plate',
      'space-location/nauvis',
      'utility/close',
      'virtual-signal/signal-A',
    ]);
  });

  it('packs discovered icons as external PNGs + icons.css without inlining them into kit.css', () => {
    const root = tmp('external');
    const game = fixture();
    const cache = join(root, 'cache');
    const packDir = join(root, 'pack');
    const baseCfg = game.config(cache, packDir);
    const cfg: KitConfig = {
      ...baseCfg,
      extract: { ...baseCfg.extract, iconSubgroups: undefined, allIcons: ['item'] },
      iconMode: 'external',
    };
    const results = runKit(cfg, ['extract', 'normalise', 'compile', 'pack']);
    expect(results.every((r) => r.status === 'wrote')).toBe(true);

    const manifest = readOutput('pack-manifest', readFileSync(join(packDir, 'pack.json'), 'utf8'));
    expect(manifest.icons['item/our-good']?.file).toBe('icons/item/our-good.png');
    expect(manifest.files['icons/item/our-good.png']).toBeDefined();
    expect(manifest.files['icons.css']).toBeDefined();
    expect(manifest.files['icons.html']).toBeDefined();
    expect(manifest.files['icons.png']).toBeUndefined();

    const kitCss = readFileSync(join(packDir, 'kit.css'), 'utf8');
    expect(kitCss).not.toContain('--fui-icons');
    expect(kitCss).toContain('.fui-icon{');
    expect(kitCss).toContain('.fui-count{');
    const iconsCss = readFileSync(join(packDir, 'icons.css'), 'utf8');
    expect(iconsCss).toContain('.fui-icon-item-our-good{background-image:url("./icons/item/our-good.png")');
  });
});

describe('Factorio widget adapters', () => {
  it('compiles checkbox, textbox, and dropdown styles into child and state selectors', () => {
    const table = {
      ...THEIRS_STYLES,
      checkbox: {
        type: 'checkbox_style',
        font: 'default',
        font_color: [1, 1, 1],
        text_padding: 8,
        default_graphical_set: { base: { position: [0, 132], size: [28, 28] } },
        selected_graphical_set: { base: { position: [56, 132], size: [28, 28] } },
        checkmark: { position: [112, 132], size: [28, 28] },
      },
      textbox: {
        type: 'textbox_style',
        font: 'default',
        font_color: [0, 0, 0],
        default_background: { base: { position: [248, 0], corner_size: 8 } },
        active_background: { base: { position: [265, 0], corner_size: 8 } },
        selection_background_color: [241, 190, 100],
      },
      dropdown_button: {
        type: 'button_style',
        font: 'default',
        default_graphical_set: { base: { position: [0, 17], corner_size: 8 } },
      },
      dropdown: {
        type: 'dropdown_style',
        left_padding: 8,
        right_padding: 4,
        button_style: { type: 'button_style', parent: 'dropdown_button' },
        list_box_style: {
          type: 'list_box_style',
          maximal_height: 300,
          scroll_pane_style: { type: 'scroll_pane_style' },
          item_style: { type: 'button_style', parent: 'button' },
        },
      },
    };
    const s = { mods: [], gui_style: table, fonts: { default: { from: 'default', size: 14 } }, icons: {} };
    const { styles } = normaliseStyles(s, s, { prefix: 'my_ui_' });
    const kit = compileKit({ styles, fonts: { default: { family: 'default', size: 14, file: null } } }, '__core__/graphics/gui-new.png' as never);

    expect(kit.classes['checkbox' as never]!.status).toBe('full');
    expect(kit.classes['textbox' as never]!.status).toBe('full');
    expect(kit.classes['dropdown' as never]!.status).toBe('full');

    expect(kit.css).toContain('.checkbox > .fui-check-box');
    expect(kit.css).toContain('.checkbox.selected > .fui-check-box::after');
    expect(kit.css).toContain('.textbox:focus, .textbox.focused');
    expect(kit.css).toContain('.textbox::selection');
    expect(kit.css).toContain('.dropdown > .fui-dropdown-btn');
    expect(kit.css).toContain('.dropdown > .fui-dropdown-popup');
    expect(kit.css).toContain('.dropdown > .fui-dropdown-popup > .fui-dropdown-opt');
  });

  it('splits tall asymmetric chevron strips and stretches 1px side edges without transparent gaps', () => {
    const missed: string[] = [];
    const layer = readLayer('base', {
      left_top: { position: [0, 0], size: 8 },
      left: { position: [0, 8], size: [8, 1] },
      left_bottom: { position: [0, 9], size: 8 },
      center: { position: [8, 0], size: [1, 32] },
      right: { position: [9, 0], size: [16, 32] },
    }, '__core__/graphics/gui-new.png' as never, missed);
    expect(missed).toEqual([]);
    expect(layer).not.toBeNull();
    expect(layer!.slice).toEqual([8, 16, 8, 8]);
    expect(layer!.sprite.parts.every((p) => p !== null)).toBe(true);
    expect(layer!.sprite.parts[4]).toEqual({ x: 8, y: 8, w: 1, h: 16 });
    expect(layer!.sprite.parts[5]).toEqual({ x: 9, y: 8, w: 16, h: 16 });

    const root = tmp('chevron');
    const imgPath = join(root, 'sheet.png');
    writeFileSync(imgPath, checker(64, 64, 5));
    const manifest = {
      schema: 'factorio-ui-kit/extract-manifest@1' as const,
      made_from: { game_version: '2.1.25' as never, mods: [], inputs: {}, library_version: '0.1.0' },
      key: 'a'.repeat(64) as never,
      sets: { theirs: 't.json', ours: 'o.json' },
      families: {},
      files: { '__core__/graphics/gui-new.png': { path: 'sheet.png', sha256: 'b'.repeat(64) as never, bytes: 100 } },
    };
    const cut = cutSprite(layer!.sprite, {}, new SheetCache(root, manifest));
    expect(cut.width).toBe(25);
    expect(cut.height).toBe(32);
    // Row 20, col 2 (stretched left middle cell) must have non-zero alpha instead of a transparent gap.
    const alpha = cut.data[(20 * cut.width + 2) * 4 + 3]!;
    expect(alpha).toBeGreaterThan(0);
  });

  it('scopes parent_hovered_font_color to buttons and skips frame titles', () => {
    const table = {
      ...THEIRS_STYLES,
      frame_title: { type: 'label_style', parent: 'label', parent_hovered_font_color: [0, 0, 0] },
      btn_lbl: { type: 'label_style', parent: 'label', parent_hovered_font_color: [0, 0, 0] },
    };
    const s = { mods: [], gui_style: table, fonts: { default: { from: 'default', size: 14 } }, icons: {} };
    const { styles } = normaliseStyles(s, s, { prefix: 'my_ui_' });
    const kit = compileKit({ styles, fonts: { default: { family: 'default', size: 14, file: null } } }, '__core__/graphics/gui-new.png' as never);
    expect(kit.css).toContain(':is(button:hover, button.hovered) > .btn_lbl');
    expect(kit.css).not.toContain('.frame_title > .fui-title');
    expect(kit.css).not.toContain(':is(:hover, .hovered) > .frame_title');
  });

  it('uses default_sprite_scale 0.5 for frame/slot/button slices and outsets', () => {
    const table = {
      ...THEIRS_STYLES,
      frame: {
        type: 'frame_style',
        graphical_set: { base: { position: [0, 0], corner_size: 8 } },
      },
      slot_button: {
        type: 'button_style',
        parent: 'button',
        default_graphical_set: {
          base: { border: 4, position: [0, 4], size: 80 },
          shadow: {
            position: [16, 4],
            corner_size: 16,
            draw_type: 'outer',
            top_outer_border_shift: 4,
            right_outer_border_shift: -4,
            bottom_outer_border_shift: -4,
            left_outer_border_shift: 4,
          },
        },
      },
    };
    const s = { mods: [], gui_style: table, fonts: { default: { from: 'default', size: 14 } }, icons: {} };
    const { styles } = normaliseStyles(s, s, { prefix: 'my_ui_' });
    const kit = compileKit({ styles, fonts: { default: { family: 'default', size: 14, file: null } } }, '__core__/graphics/gui-new.png' as never, 0.5);
    expect(kit.css).toContain('.frame{');
    expect(kit.css).toContain('8 fill / 4px stretch');
    expect(kit.css).toContain('inset:-4px');
    expect(kit.css).toContain('16 / 8px stretch');
  });

  it('anchors multi-pixel edge strips inside cutSprite instead of smearing them across taller corners', () => {
    const missed: string[] = [];
    const layer = readLayer('shadow', {
      draw_type: 'outer',
      left_top: { position: [0, 0], size: 16 },
      top: { position: [16, 0], size: [1, 8] },
      right_top: { position: [18, 0], size: 16 },
    }, '__core__/graphics/gui-new.png' as never, missed);
    expect(missed).toEqual([]);
    expect(layer).not.toBeNull();
    expect(layer!.slice).toEqual([16, 16, 0, 16]);
    expect(layer!.outset).toEqual([8, 8, 0, 8]);

    const root = tmp('anchor-top');
    const imgPath = join(root, 'sheet.png');
    writeFileSync(imgPath, checker(64, 64, 7));
    const manifest = {
      schema: 'factorio-ui-kit/extract-manifest@1' as const,
      made_from: { game_version: '2.1.25' as never, mods: [], inputs: {}, library_version: '0.1.0' },
      key: 'c'.repeat(64) as never,
      sets: { theirs: 't.json', ours: 'o.json' },
      families: {},
      files: { '__core__/graphics/gui-new.png': { path: 'sheet.png', sha256: 'd'.repeat(64) as never, bytes: 100 } },
    };
    const cut = cutSprite(layer!.sprite, {}, new SheetCache(root, manifest));
    expect(cut.width).toBe(33);
    expect(cut.height).toBe(16);
    // Top center cell (x=16): top 8 rows are opaque, bottom 8 rows stay transparent (not stretched to 16px).
    expect(cut.data[(2 * cut.width + 16) * 4 + 3]!).toBeGreaterThan(0);
    expect(cut.data[(12 * cut.width + 16) * 4 + 3]!).toBe(0);
  });

  it('compiles increase_height_when_selected tabs, chevron button clearance, and center-aligned checkboxes', () => {
    const table = {
      ...THEIRS_STYLES,
      tabbed_pane: {
        type: 'tabbed_pane_style',
        tab_container: { type: 'table_style' },
        tab_content_frame: { type: 'frame_style' },
      },
      tab: {
        type: 'tab_style',
        font: 'default',
        top_padding: 7,
        bottom_padding: 9,
        increase_height_when_selected: true,
        default_graphical_set: { base: { position: [0, 0], corner_size: 8 } },
        hovered_graphical_set: { base: { position: [17, 0], corner_size: 8 } },
        selected_graphical_set: { base: { position: [34, 0], corner_size: 8 } },
      },
      confirm_button: {
        type: 'button_style',
        parent: 'button',
        padding: 0,
        right_padding: 8,
        default_graphical_set: {
          base: {
            left_top: { position: [0, 0], size: 8 },
            left: { position: [0, 8], size: [8, 1] },
            left_bottom: { position: [0, 9], size: 8 },
            center: { position: [8, 0], size: [1, 32] },
            right: { position: [9, 0], size: [24, 32] },
          },
        },
      },
      back_button: {
        type: 'button_style',
        parent: 'button',
        padding: 0,
        left_padding: 8,
        default_graphical_set: {
          base: {
            left: { position: [0, 0], size: [24, 32] },
            center: { position: [24, 0], size: [1, 32] },
            right_top: { position: [25, 0], size: 8 },
            right: { position: [25, 8], size: [8, 1] },
            right_bottom: { position: [25, 9], size: 8 },
          },
        },
      },
      checkbox: {
        type: 'checkbox_style',
        font: 'default',
        vertical_align: 'center',
        default_graphical_set: { base: { position: [0, 0], size: [28, 28] } },
      },
    };
    const s = { mods: [], gui_style: table, fonts: { default: { from: 'default', size: 14 } }, icons: {} };
    const { styles } = normaliseStyles(s, s, { prefix: 'my_ui_' });
    const kit = compileKit({ styles, fonts: { default: { family: 'default', size: 14, file: null } } }, '__core__/graphics/gui-new.png' as never, 0.5);

    expect(kit.classes['tab' as never]!.status).toBe('full');
    expect(kit.css).toContain('.tabbed_pane > .fui-tabs{isolation:auto;position:relative;grid-auto-flow:column;justify-content:start;align-items:end}');
    expect(kit.css).toContain('.tabbed_pane > .fui-tabs > .selected{z-index:2;margin-bottom:-4px}');
    expect(kit.css).toContain('.tab.selected{');
    expect(kit.css).toContain('padding-top:9px;padding-bottom:13px');
    const tabLine = (sel: string) => kit.css.split('\n').find((l) => l.startsWith(`${sel}{`)) ?? '';
    const spriteOf = (r: string) => /border-image:var\(--fui-s-(\w+)\)/.exec(r)?.[1];
    expect(spriteOf(tabLine('.tab.selected:hover, .tab.selected.hovered'))).toBe(spriteOf(tabLine('.tab.selected')));
    expect(kit.css).toContain('.confirm_button{');
    expect(kit.css).toContain('padding-right:20px');
    expect(kit.css).toContain('.back_button{');
    expect(kit.css).toContain('padding-left:20px');
    expect(kit.css).toContain('.checkbox{align-items:center');
    expect(kit.css).not.toContain('.checkbox{justify-content:center');
  });

  it('rejects game paths that attempt directory traversal outside the mod root', () => {
    const root = tmp('locate');
    const dataDir = join(root, 'data');
    mkdirSync(join(dataDir, 'base'), { recursive: true });
    writeFileSync(join(root, 'outside.png'), 'nope');
    expect(() => locate('__base__/../../outside.png', dataDir, {})).toThrow(/escapes mod root/);
  });
});
