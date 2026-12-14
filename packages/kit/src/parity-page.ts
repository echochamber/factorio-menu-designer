// Stage 6: the parity page. parity.json drawn for a person: how much of the game's GUI the kit draws, where the gaps
// are (by style type or by the property that is missing), and what changed since the previous report. Static HTML, a
// view for each grouping and filter, and a small script that switches between them; nothing loaded from outside.
import { compareStrings } from './json.js';
import type { ParityReport, StyleStatus } from './schemas.js';

export interface ParityPageInput {
  report: ParityReport;
  /** The report `report.previous` names (main's), for what each style was before; null when it is not at hand. */
  previous: ParityReport | null;
  /** Each style with a sample in a pack page, and the sample's address (`gallery.html#style-button`). */
  samples: Record<string, string>;
  /** The gallery page, for the header's link; null when there is none. */
  gallery: string | null;
  /** The stage's key, written into the page so the next run can tell it is current. */
  key: string;
}

type Style = ParityReport['styles'][keyof ParityReport['styles']];
const entries = (r: ParityReport) => Object.entries(r.styles) as [string, Style][];
type Letter = 'f' | 'p' | 'n';
type Filter = 'all' | 'full' | 'partial' | 'missing' | 'ours' | 'changed';

const KEY_META = 'factorio-ui-kit-key';
/** The key a page was written with, or null. */
export function pageKey(html: string): string | null {
  return new RegExp(`<meta name="${KEY_META}" content="([0-9a-f]+)">`).exec(html)?.[1] ?? null;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LETTER: Record<StyleStatus, Letter> = { full: 'f', partial: 'p', 'no-adapter': 'n' };
const WORD: Record<Letter, string> = { f: 'Full', p: 'Partial', n: 'Missing' };
const RANK: Record<Letter, number> = { f: 0, p: 1, n: 2 };
const typeName = (t: string) => t.replace(/_style$/, '');
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const signed = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);
const blank = (n: number) => (n ? String(n) : '');

const I = {
  f: '<svg class="st f" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M5.3 8.2l1.9 1.9 3.6-3.8"/></svg>',
  p: '<svg class="st p" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor"/></svg>',
  n: '<svg class="st n" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" stroke-dasharray="2.4 2"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></svg>',
  ours: '<svg viewBox="0 0 16 16"><path d="M8 2l5 3v6l-5 3-5-3V5z"/></svg>',
  chg: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M8 5v3l2 1.5"/></svg>',
  gal: '<svg viewBox="0 0 16 16"><rect x="2.5" y="2.5" width="11" height="11" rx="2"/><path d="M2.5 10l3-3 3 3 2-2 2.5 2.5"/></svg>',
  up: '<svg viewBox="0 0 16 16"><path d="M8 13V3M4 7l4-4 4 4"/></svg>',
  jump: '<svg viewBox="0 0 16 16"><path d="M6 4h6v6M12 4l-7 7"/></svg>',
  skip: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M4 12l8-8"/></svg>',
};

/** How many rows a list shows before its "Show more". */
const SHOWN_TYPES = 12;
const SHOWN_STYLES = 8;

/**
 * The row a missed property is counted under: siblings whose names start with the same two words (the six
 * `overall_tiling_*` of one graphical set) are one row, since one adapter draws them; any other property is its own.
 */
function familyOf(key: string, families: Map<string, Set<string>>): string {
  const f = familyName(key);
  return (families.get(f)?.size ?? 0) > 1 ? f : key;
}
function familyName(key: string): string {
  const i = key.lastIndexOf('.');
  const words = key.slice(i + 1).split('_');
  return words.length > 2 ? `${key.slice(0, i + 1)}${words.slice(0, 2).join('_')}_*` : key;
}

interface Model {
  report: ParityReport;
  previous: ParityReport | null;
  samples: Record<string, string>;
  /** Every style but the removed, by name. */
  live: [string, Style][];
  families: Map<string, Set<string>>;
  /** Each type with no adapter: how many properties its styles set. */
  typeProps: Map<string, number>;
}

function model(input: ParityPageInput): Model {
  const { report } = input;
  const live = entries(report).filter(([, s]) => s.changed?.kind !== 'removed').sort(([a], [b]) => compareStrings(a, b));
  const families = new Map<string, Set<string>>();
  for (const [, s] of live) {
    if (s.status !== 'partial') continue;
    for (const m of s.missed) {
      const k = `${s.type}.${m}`;
      const f = familyName(k);
      (families.get(f) ?? families.set(f, new Set()).get(f)!).add(k);
    }
  }
  const typeProps = new Map<string, number>();
  for (const k of Object.keys(report.properties)) {
    const t = k.slice(0, k.indexOf('.'));
    typeProps.set(t, (typeProps.get(t) ?? 0) + 1);
  }
  return { report, previous: input.previous, samples: input.samples, live, families, typeProps };
}

/** The styles a filter shows. All, Full, Partial and Missing count the game's styles; Ours ours; Changed both. */
function stylesFor(m: Model, filter: Filter): [string, Style][] {
  switch (filter) {
    case 'all': return m.live.filter(([, s]) => s.origin === 'theirs');
    case 'full': return m.live.filter(([, s]) => s.origin === 'theirs' && s.status === 'full');
    case 'partial': return m.live.filter(([, s]) => s.origin === 'theirs' && s.status === 'partial');
    case 'missing': return m.live.filter(([, s]) => s.origin === 'theirs' && s.status === 'no-adapter');
    case 'ours': return m.live.filter(([, s]) => s.origin === 'ours');
    case 'changed': return entries(m.report).filter(([, s]) => s.changed !== null).sort(([a], [b]) => compareStrings(a, b));
  }
}

// Pieces.

function mix(f: number, p: number, n: number, big = false, tick: number | null = null, tickTitle = ''): string {
  const t = f + p + n;
  const parts = ([['s-f', f, 'Full'], ['s-p', p, 'Partial'], ['s-n', n, 'Missing']] as const)
    .filter((x) => x[1])
    .map((x) => `<i class="${x[0]}" style="flex:${x[1]}" title="${x[2]} · ${x[1]} (${pct(x[1], t)}%)"></i>`).join('');
  const mark = tick === null ? '' : `<span class="tick" style="left:${Math.round(tick * 10000) / 100}%" title="${esc(tickTitle)}"></span>`;
  return `<div class="${big ? 'bar' : 'mix'}">${parts}${mark}</div>`;
}

function srow(name: string, s: Style): string {
  const l = LETTER[s.status];
  const sub = l === 'p' ? `${s.missed.length} missed` : l === 'n' ? 'no adapter' : '';
  return `<button type="button" class="srow" data-style="${esc(name)}">${I[l]}<span class="mono nm">${esc(name)}</span><span class="num sub">${sub}</span></button>`;
}

/** Style rows, worst first, the first few shown and the rest behind a "more" button. */
function styleList(styles: [string, Style][], extraLabel?: (rest: [string, Style][]) => string): string {
  const sorted = [...styles].sort(([a, x], [b, y]) => RANK[LETTER[y.status]] - RANK[LETTER[x.status]] || y.missed.length - x.missed.length || compareStrings(a, b));
  const shown = sorted.slice(0, SHOWN_STYLES);
  const rest = sorted.slice(SHOWN_STYLES);
  let h = `<div class="inner">${shown.map(([n, s]) => srow(n, s)).join('')}`;
  if (rest.length) {
    const label = extraLabel ? extraLabel(rest) : restLabel(rest);
    h += `<div class="extra">${rest.map(([n, s]) => srow(n, s)).join('')}</div><button type="button" class="more" data-more>${label}</button>`;
  }
  return `${h}</div>`;
}

function restLabel(rest: [string, Style][]): string {
  const c = { n: 0, p: 0, f: 0 };
  for (const [, s] of rest) c[LETTER[s.status]]++;
  return (['n', 'p', 'f'] as const).filter((l) => c[l]).map((l, i) => `${c[l]}${i ? '' : ' more'} ${WORD[l].toLowerCase()}`).join(' \u00b7 ');
}

function lhead(group: 'type' | 'prop', title: string, meta: string): string {
  const b = (g: string, label: string) => `<button type="button" data-g="${g}" data-label="${label}"${g === group ? ' class="on"' : ''}>${label}</button>`;
  return `<div class="lhead"><span class="pseg" role="group" aria-label="Group">${b('type', 'By type')}${b('prop', 'By missing property')}</span><h2>${esc(title)}</h2><span class="m">${esc(meta)}</span></div>`;
}

// The views.

interface TypeRow { t: string; styles: [string, Style][]; f: number; p: number; n: number }
function typeRows(styles: [string, Style][]): TypeRow[] {
  const by = new Map<string, TypeRow>();
  for (const e of styles) {
    const r = by.get(e[1].type) ?? by.set(e[1].type, { t: e[1].type, styles: [], f: 0, p: 0, n: 0 }).get(e[1].type)!;
    r.styles.push(e);
    r[LETTER[e[1].status]]++;
  }
  return [...by.values()].sort((a, b) => b.p + b.n - (a.p + a.n) || b.styles.length - a.styles.length || compareStrings(a.t, b.t));
}

function typeRow(r: TypeRow): string {
  return `<details class="grp" data-type="${esc(r.t)}"><summary class="row rt"><span class="mono nm">${esc(typeName(r.t))}</span>${mix(r.f, r.p, r.n)}<span class="num">${r.styles.length}</span><span class="num">${blank(r.p)}</span><span class="num">${blank(r.n)}</span>${I.chev}</summary>${styleList(r.styles)}</details>`;
}

const TYPE_COLS = '<div class="colh rt"><span>Type</span><span>Mix</span><span class="r">Styles</span><span class="r">Partial</span><span class="r">Missing</span><span></span></div>';

function typeView(m: Model, filter: Exclude<Filter, 'changed'>): { title: string; meta: string; body: string } {
  const styles = stylesFor(m, filter);
  const rows = typeRows(styles);
  if (filter === 'missing') {
    let h = '<div class="colh rm"><span>Type</span><span class="r">Properties</span><span class="r">Styles</span><span></span></div><div class="list">';
    for (const r of rows) {
      h += `<details class="grp" data-type="${esc(r.t)}"><summary class="row rm"><span class="mono nm">${esc(typeName(r.t))}</span><span class="num">${m.typeProps.get(r.t) ?? 0}</span><span class="num">${r.styles.length}</span>${I.chev}</summary>${styleList(r.styles)}</details>`;
    }
    return { title: 'Missing', meta: `${plural(rows.length, 'type')}, ${plural(styles.length, 'style')}`, body: `${h}</div>` };
  }
  const fold = filter === 'all';
  const gaps = fold ? rows.filter((r) => r.p + r.n) : rows;
  const done = fold ? rows.filter((r) => !(r.p + r.n)) : [];
  let h = `${TYPE_COLS}<div class="list">`;
  h += gaps.slice(0, SHOWN_TYPES).map(typeRow).join('');
  if (gaps.length > SHOWN_TYPES) {
    h += `<div class="extra">${gaps.slice(SHOWN_TYPES).map(typeRow).join('')}</div>`;
    h += `<button type="button" class="more" data-more>Show ${gaps.length - SHOWN_TYPES} more ${fold ? 'types with gaps' : 'types'}</button>`;
  }
  if (done.length) {
    const f = done.reduce((a, r) => a + r.f, 0);
    h += `<details class="grp"><summary class="row rt" title="${esc(done.map((r) => typeName(r.t)).join(', '))}"><span class="nm dim">${plural(done.length, 'type')} complete</span>${mix(f, 0, 0)}<span class="num">${f}</span><span></span><span></span>${I.chev}</summary><div class="inner nest">${done.map(typeRow).join('')}</div></details>`;
  }
  h += '</div>';
  if (!rows.length) h = `<p class="empty">${filter === 'ours' ? 'None of ours.' : 'No styles.'}</p>`;
  const title = { all: 'Where the gaps are', full: 'Full', partial: 'Partial', ours: 'Ours' }[filter];
  return { title, meta: plural(rows.length, 'type'), body: h };
}

interface PropRow { key: string; whole: boolean; props: number; styles: [string, Style][]; completes: number }
function propRows(m: Model, filter: Exclude<Filter, 'changed' | 'full'>): PropRow[] {
  const styles = stylesFor(m, filter);
  const rows = new Map<string, PropRow>();
  if (filter !== 'missing') {
    for (const e of styles) {
      const [, s] = e;
      if (s.status !== 'partial') continue;
      const keys = [...new Set(s.missed.map((x) => familyOf(`${s.type}.${x}`, m.families)))];
      for (const k of keys) {
        const r = rows.get(k) ?? rows.set(k, { key: k, whole: false, props: m.families.get(k)?.size ?? 1, styles: [], completes: 0 }).get(k)!;
        r.styles.push(e);
        if (keys.length === 1) r.completes++;
      }
    }
  }
  if (filter !== 'partial') {
    for (const r of typeRows(styles.filter(([, s]) => s.status === 'no-adapter'))) {
      rows.set(r.t, { key: r.t, whole: true, props: m.typeProps.get(r.t) ?? 0, styles: r.styles, completes: r.styles.length });
    }
  }
  return [...rows.values()].sort((a, b) => b.completes - a.completes || b.styles.length - a.styles.length || Number(b.whole) - Number(a.whole) || compareStrings(a.key, b.key));
}

function propName(key: string, whole: boolean): string {
  if (whole) return `<span class="mono">${esc(typeName(key))}</span> <span class="crm">›</span> <span class="sub">whole type</span>`;
  const parts = key.split('.');
  parts[0] = typeName(parts[0]!);
  return parts.filter((x) => x !== 'base').map((x) => `<span class="mono">${esc(x)}</span>`).join(' <span class="crm">›</span> ');
}

function propRow(r: PropRow): string {
  const sub = r.props > 1 ? `<div class="sub">${r.props} properties</div>` : '';
  return `<details class="grp" data-prop="${esc(r.key)}"><summary class="row rp"><div class="nm">${propName(r.key, r.whole)}${sub}</div><span class="num">${blank(r.completes)}</span><span class="num">${r.styles.length}</span>${I.chev}</summary>${styleList(r.styles)}</details>`;
}

function propView(m: Model, filter: Exclude<Filter, 'changed'>): { title: string; meta: string; body: string } {
  const title = { all: 'Where the gaps are', full: 'Full', partial: 'Partial', missing: 'Missing', ours: 'Ours' }[filter];
  if (filter === 'full') return { title, meta: '', body: '<p class="empty">A style drawn in full misses nothing.</p>' };
  const rows = propRows(m, filter);
  if (!rows.length) return { title, meta: '', body: `<p class="empty">${filter === 'ours' ? 'Nothing of ours is missing.' : 'Nothing is missing.'}</p>` };
  let h = '<div class="colh rp"><span>Property with no adapter</span><span class="r" title="Styles this alone turns full">Completes</span><span class="r" title="Styles that use it">Used by</span><span></span></div><div class="list">';
  h += rows.slice(0, SHOWN_TYPES).map(propRow).join('');
  if (rows.length > SHOWN_TYPES) {
    h += `<div class="extra">${rows.slice(SHOWN_TYPES).map(propRow).join('')}</div><button type="button" class="more" data-more>Show ${rows.length - SHOWN_TYPES} more</button>`;
  }
  h += '</div>';
  const whole = rows.filter((r) => r.whole).length;
  const meta = filter === 'missing'
    ? plural(whole, 'adapter') + ' to write'
    : filter === 'all' ? `${plural(m.report.summary.properties_without_adapter, 'property has', 'properties have')} no adapter` : plural(rows.length, 'row');
  return { title, meta, body: h };
}

/** What a style was in the previous report, when it is at hand. */
function wasOf(m: Model, name: string): Letter | null {
  const b = m.previous ? (m.previous.styles as Record<string, Style>)[name] : undefined;
  return b && b.changed?.kind !== 'removed' ? LETTER[b.status] : null;
}

function changeLine(s: Style): string {
  const c = s.changed!;
  if (c.kind === 'removed') return '';
  if (c.kind === 'added') {
    if (s.status === 'no-adapter') return `${typeName(s.type)} has no adapter`;
    if (s.status === 'partial') return `misses ${s.missed.slice(0, 3).join(', ')}${s.missed.length > 3 ? ', ...' : ''}`;
    return plural(Object.keys(s.property_hashes).length, 'property', 'properties');
  }
  const list = (sign: string, ps?: string[]) => (ps?.length ? `${sign} ${ps.join(', ')}` : '');
  return [list('+', c.properties_added), list('−', c.properties_removed), list('~', c.properties_changed)].filter(Boolean).join(' · ');
}

const KIND_ORDER = { added: 1, changed: 2, removed: 3 } as const;

function changeView(m: Model, group: 'type' | 'prop', since: string, newVersion: boolean): { title: string; meta: string; body: string } {
  const styles = stylesFor(m, 'changed');
  const title = `Changed since ${since}`;
  if (group === 'type') {
    const worse = (n: string, s: Style) => {
      const was = wasOf(m, n);
      return s.changed!.kind !== 'removed' && was !== null && RANK[LETTER[s.status]] > RANK[was];
    };
    const sorted = [...styles].sort(([a, x], [b, y]) => Number(worse(b, y)) - Number(worse(a, x)) || KIND_ORDER[x.changed!.kind] - KIND_ORDER[y.changed!.kind] || compareStrings(x.type, y.type) || compareStrings(a, b));
    let h = '<div class="colh rc"><span>Change</span><span>Style</span><span>Now</span><span></span></div><div class="list">';
    for (const [n, s] of sorted) {
      const kind = s.changed!.kind;
      const was = kind === 'removed' ? LETTER[s.status] : wasOf(m, n);
      const now = kind === 'removed'
        ? `<span class="sub">was ${WORD[was!]}</span>`
        : `<span class="pill ${LETTER[s.status]}">${WORD[LETTER[s.status]]}</span>${was && was !== LETTER[s.status] ? ` <span class="sub">was ${WORD[was]}</span>` : ''}`;
      const line = changeLine(s);
      const open = kind === 'removed' ? '' : ` data-style="${esc(n)}"`;
      h += `<div class="row rc"${open}><span><span class="pill k">${kind[0]!.toUpperCase()}${kind.slice(1)}</span></span><div class="nm"><span class="mono crm">${esc(typeName(s.type))} ›</span> <span class="mono">${esc(n)}</span>${line ? `<div class="sub mono">${esc(line)}</div>` : ''}</div><span class="stc">${now}</span>${open ? I.chev : '<span></span>'}</div>`;
    }
    return { title, meta: plural(styles.length, 'style'), body: `${h}</div>` };
  }
  // By property: each property a changed style added, changed or removed, with what the kit does with it now.
  const rows = new Map<string, { type: string; prop: string; kind: 'added' | 'changed' | 'removed'; styles: [string, Style][] }>();
  for (const e of styles) {
    const c = e[1].changed!;
    for (const [kind, ps] of [['added', c.properties_added], ['changed', c.properties_changed], ['removed', c.properties_removed]] as const) {
      for (const p of ps ?? []) {
        const k = `${kind}|${e[1].type}.${p}`;
        (rows.get(k) ?? rows.set(k, { type: e[1].type, prop: p, kind, styles: [] }).get(k)!).styles.push(e);
      }
    }
  }
  if (!rows.size) return { title, meta: '', body: '<p class="empty">Only whole styles were added or removed.</p>' };
  const missing = new Map(propRows(m, 'all').concat(propRows(m, 'ours')).map((r) => [r.key, r.completes]));
  const sorted = [...rows.values()].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || b.styles.length - a.styles.length || compareStrings(`${a.type}.${a.prop}`, `${b.type}.${b.prop}`));
  let h = '<div class="colh rp"><span>Property</span><span class="r" title="Styles an adapter for it turns full">Completes</span><span class="r" title="Changed styles with it">Used by</span><span></span></div><div class="list">';
  for (const r of sorted) {
    const adapter = m.report.properties[`${r.type}.${r.prop}`]?.adapter;
    const what = r.kind === 'added' ? (newVersion ? `New in ${m.report.game.version}` : 'New') : r.kind === 'changed' ? 'Values changed' : 'Removed';
    const now = r.kind === 'removed' ? '' : adapter === null || adapter === undefined ? ' · no adapter' : adapter.startsWith('skip:') ? ' · skipped' : r.kind === 'changed' ? ' · still drawn' : ' · drawn';
    const completes = missing.get(familyOf(`${r.type}.${r.prop}`, m.families)) ?? 0;
    h += `<details class="grp"><summary class="row rp"><div class="nm"><span class="mono">${esc(typeName(r.type))}</span> <span class="crm">›</span> <span class="mono">${esc(r.prop)}</span><div class="sub">${what}${now}</div></div><span class="num">${blank(completes)}</span><span class="num">${r.styles.length}</span>${I.chev}</summary>${styleList(r.styles.filter(([, s]) => s.changed!.kind !== 'removed'))}</details>`;
  }
  return { title, meta: plural(rows.size, 'property', 'properties'), body: `${h}</div>` };
}

// The style detail, one card a style, shown beside the list when its row is pressed.
function detail(m: Model, name: string, s: Style): string {
  const l = LETTER[s.status];
  const props = Object.keys(s.property_hashes);
  const missedTop = new Set(s.missed.map((x) => x.split('.')[0]!));
  const drawn = new Map<string, number>();
  const skipped = new Map<string, number>();
  for (const p of props) {
    const a = m.report.properties[`${s.type}.${p}`]?.adapter;
    if (!a || missedTop.has(p)) continue;
    const into = a.startsWith('skip:') ? skipped : drawn;
    const id = a.replace(/^skip:/, '');
    into.set(id, (into.get(id) ?? 0) + 1);
  }
  const grp = (map: Map<string, number>, skip: boolean) => [...map].sort((a, b) => b[1] - a[1] || compareStrings(a[0], b[0]))
    .map(([a, n]) => `<div class="prow">${skip ? I.skip : ''}<span class="mono">${esc(a)}</span><span class="num">${n}</span></div>`).join('');
  const sum = (map: Map<string, number>) => [...map.values()].reduce((a, b) => a + b, 0);
  const jump = (x: string) => {
    const target = s.status === 'no-adapter' ? s.type : familyOf(`${s.type}.${x}`, m.families);
    return `<button type="button" class="prow" data-jump="${esc(target)}" title="Show it under By missing property"><span class="mono">${esc(x)}</span>${I.jump}</button>`;
  };
  const sample = m.samples[name];
  let h = `<aside class="dcard" data-card="${esc(name)}" hidden><div class="hd">${I[l]}<span class="mono">${esc(name)}</span><span class="pill ${l}">${WORD[l]}</span></div>`;
  h += `<div class="crumbs">${esc(typeName(s.type))} › ${plural(props.length, 'property', 'properties')}${s.origin === 'ours' ? ' · ours' : ''}</div>`;
  if (sample) h += `<div class="links"><a class="ghost" href="${esc(sample)}">${I.gal}See it in the gallery</a></div>`;
  if (s.missed.length) h += `<div class="dsec"><h3>${s.status === 'no-adapter' ? 'No adapter for its type' : 'Missed'} <span>${s.missed.length}</span></h3>${s.missed.map(jump).join('')}</div>`;
  if (drawn.size) h += `<div class="dsec"><h3>Drawn, by adapter <span>${sum(drawn)}</span></h3>${grp(drawn, false)}</div>`;
  if (skipped.size) h += `<div class="dsec"><h3>Skipped <span>${sum(skipped)}</span></h3>${grp(skipped, true)}</div>`;
  return `${h}</aside>`;
}

// The page.

export function renderParityPage(input: ParityPageInput): string {
  const m = model(input);
  const { report, previous } = m;
  const theirs = report.summary.theirs;
  const all = theirs.full + theirs.partial + theirs.no_adapter;
  const ours = report.summary.ours;
  const oursAll = ours.full + ours.partial + ours.no_adapter;
  const changes = report.summary.changes;
  const changedCount = stylesFor(m, 'changed').length;
  const updated = report.previous !== null && changes.added + changes.removed + changes.changed + report.summary.files_changed > 0;
  const newVersion = report.previous !== null && report.previous.game_version !== report.game.version;
  const since = newVersion ? `Factorio ${report.previous!.game_version}` : 'the last report';
  const prevTheirs = updated && previous ? previous.summary.theirs : null;
  const prevAll = prevTheirs ? prevTheirs.full + prevTheirs.partial + prevTheirs.no_adapter : 0;

  // Header.
  const mods = report.game.mods;
  let h = `<header class="ph"><div class="t"><div class="crumb">UI kit</div><h1 class="pt">UI kit parity</h1><div class="meta" title="${esc(`${mods.join(', ')} · library ${report.made_from.library_version}`)}">Factorio ${esc(report.game.version)} · ${plural(mods.length, 'mod')}</div></div>`;
  if (input.gallery) h += `<a class="outl" href="${esc(input.gallery)}">${I.gal}Open the gallery</a>`;
  h += '</header>';

  // What changed since the previous report, only when something did.
  if (updated) {
    const parts = [changes.added && `${plural(changes.added, 'style')} added`, changes.changed && `${changes.changed} changed`, changes.removed && `${changes.removed} removed`].filter(Boolean).join(', ');
    const head = newVersion ? `<b>Game updated to ${esc(report.game.version)}</b> <span>from ${esc(report.previous!.game_version)}${parts ? ` · ${parts}` : ''}</span>` : `<b>Changed since the last report</b>${parts ? ` <span>${parts}</span>` : ''}`;
    const files = report.files_changed;
    const fileNote = files.length ? `<span class="ghost" title="${esc(files.slice(0, 20).join(', ') + (files.length > 20 ? ', ...' : ''))}">${plural(files.length, 'file')} changed</span>` : '';
    h += `<div class="upd">${I.up}<div class="w">${head}</div>${fileNote}</div>`;
  }

  // At a glance: the game's styles drawn in full, the bar, and its legend as the filters.
  const tick = prevTheirs && prevAll ? prevTheirs.full / prevAll : null;
  const was = prevTheirs && prevAll && pct(prevTheirs.full, prevAll) !== pct(theirs.full, all) ? `<span class="was">was ${pct(prevTheirs.full, prevAll)}%</span>` : '';
  const delta = (now: number, before: number | undefined) => (prevTheirs && before !== undefined && now !== before ? `<span class="d">${signed(now - before)}</span>` : '');
  const card = (f: Filter, sw: string, label: string, n: number, before?: number) => `<button type="button" class="card${f === 'all' ? ' on' : ''}" data-f="${f}" aria-pressed="${f === 'all'}"><span class="lb"><span class="sw ${sw}"></span>${label}</span><span class="ct">${n}${delta(n, before)}</span></button>`;
  const oursTitle = ours.full === oursAll ? `All ${oursAll} of ours are drawn in full` : `${ours.full} of our ${oursAll} are drawn in full`;
  h += `<section class="sum"><div class="big"><span class="n">${pct(theirs.full, all)}%</span><span class="l">of the game's styles drawn in full</span>${was}</div>`;
  h += mix(theirs.full, theirs.partial, theirs.no_adapter, true, tick, prevTheirs ? `${report.previous!.game_version}: ${pct(prevTheirs.full, prevAll)}% full` : '');
  h += `<div class="filters"><div class="cards">${card('all', 'all', 'All game styles', all, prevTheirs ? prevAll : undefined)}${card('full', 's-f', 'Full', theirs.full, prevTheirs?.full)}${card('partial', 's-p', 'Partial', theirs.partial, prevTheirs?.partial)}${card('missing', 's-n', 'Missing', theirs.no_adapter, prevTheirs?.no_adapter)}</div><div class="div"></div>`;
  h += `<div class="chips"><button type="button" class="chip" data-f="ours" aria-pressed="false" title="${oursTitle}"><span class="lb">${I.ours}Ours</span><span class="ct">${oursAll}</span></button>`;
  h += `<button type="button" class="chip" data-f="changed" aria-pressed="false" title="Since ${esc(since)}"${changedCount ? '' : ' disabled'}><span class="lb">${I.chg}Changed</span><span class="ct${changedCount ? '' : ' z'}">${changedCount}</span></button></div></div></section>`;

  // The list: one view for each grouping and filter; the script shows the one picked.
  const views: string[] = [];
  const view = (group: 'type' | 'prop', filter: Filter, v: { title: string; meta: string; body: string }) => {
    const shown = group === 'type' && filter === 'all';
    views.push(`<section class="view" data-view="${group}:${filter}"${shown ? '' : ' hidden'}>${lhead(group, v.title, v.meta)}${v.body}</section>`);
  };
  for (const f of ['all', 'full', 'partial', 'missing', 'ours'] as const) {
    view('type', f, typeView(m, f));
    view('prop', f, propView(m, f));
  }
  if (changedCount) {
    view('type', 'changed', changeView(m, 'type', since, newVersion));
    view('prop', 'changed', changeView(m, 'prop', since, newVersion));
  }
  const cards = m.live.map(([n, s]) => detail(m, n, s)).join('');
  h += `<div class="split" id="split"><div class="views">${views.join('')}</div><div class="detail" id="detail">${cards}</div></div>`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="${KEY_META}" content="${esc(input.key)}">
<title>UI kit parity: Factorio ${esc(report.game.version)}</title>
<!-- Written by factorio-ui-kit's page stage (\`pnpm kit page\`) from parity.json; do not edit. -->
<style>
${CSS}
</style></head>
<body><main class="page" id="page">
${h}
</main>
<script>
${SCRIPT}
</script></body></html>
`;
}

const CSS = `:root{color-scheme:dark;--bg-0:#0d1117;--bg-1:#151b23;--bg-2:#262c36;--bg-3:#2a313c;--line:#3d444d;--line-strong:#656c76;--text-1:#f0f6fc;--text-2:#9198a1;--text-3:#656c76;--accent-fill:#1f6feb;--accent-tint:#388bfd26;--open:#d29922;--answered:#3fb950;--done:#ab7df8;--sans:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;--mono:ui-monospace,SFMono-Regular,Menlo,monospace}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg-0)}
body{color:var(--text-1);font:14px/20px var(--sans)}
button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;padding:0}
button:disabled{cursor:default}
a{color:inherit;text-decoration:none}
svg{fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
[hidden]{display:none!important}
.page{max-width:1240px;padding:24px}
.ph{display:flex;align-items:flex-start;gap:16px;margin-bottom:16px}
.ph .t{flex:1;min-width:0}
.crumb{font-size:13px;color:var(--text-2);margin-bottom:4px}
h1.pt{font-size:20px;line-height:28px;margin:0;font-weight:600}
.meta{font-size:13px;color:var(--text-2);margin-top:2px}
.outl{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:1px solid var(--line-strong);border-radius:6px;font-size:13px;white-space:nowrap}
.outl:hover{background:var(--bg-2)}
.outl svg{width:14px;height:14px}
.upd{display:flex;align-items:center;gap:12px;padding:12px 16px;margin-bottom:16px;background:var(--bg-1);border:1px solid var(--line);border-radius:8px;box-shadow:inset 3px 0 0 var(--done)}
.upd svg{width:16px;height:16px;color:var(--done);flex:none}
.upd .w{flex:1;min-width:0}.upd .w b{font-weight:600}.upd .w span{color:var(--text-2)}
.ghost{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 8px;border-radius:6px;color:var(--text-2);font-size:13px;white-space:nowrap}
.ghost svg{width:14px;height:14px}
a.ghost:hover{background:var(--bg-2)}
.sum{background:var(--bg-1);border:1px solid var(--line);border-radius:8px;padding:16px}
.big{display:flex;align-items:baseline;gap:8px;margin-bottom:12px}
.big .n{font-size:32px;line-height:40px;font-weight:600;font-variant-numeric:tabular-nums}
.big .l{color:var(--text-2);font-size:13px}
.big .was{color:var(--text-3);font-size:13px}
.bar{position:relative;display:flex;gap:2px;height:12px;border-radius:6px}
.bar i{display:block;height:100%}
.bar i:first-child{border-radius:6px 0 0 6px}.bar i:last-of-type{border-radius:0 6px 6px 0}
.s-f{background:var(--answered)}.s-p{background:var(--open)}.s-n{background:repeating-linear-gradient(135deg,#656c76 0 3px,#3d444d 3px 6px)}
.tick{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--text-1);border-radius:1px}
.filters{display:flex;gap:16px;margin-top:16px;align-items:stretch}
.cards{flex:1;display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
.card{display:flex;flex-direction:column;justify-content:center;gap:2px;min-height:72px;padding:12px 16px;background:var(--bg-1);border:1px solid var(--line);border-radius:8px;text-align:left}
.card:hover{background:var(--bg-2);border-color:var(--line-strong)}
.card .lb{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text-2)}
.card .ct{font-size:22px;line-height:28px;font-weight:600;font-variant-numeric:tabular-nums}
.card .d{font-size:13px;font-weight:400;color:var(--text-3);margin-left:6px}
.card.on,.chip.on{border-color:var(--accent-fill);box-shadow:inset 0 0 0 1px var(--accent-fill);background:var(--accent-tint)}
.card.on .lb,.chip.on .lb{color:var(--text-1)}
.sw{width:10px;height:10px;border-radius:3px;flex:none}
.sw.all{background:none;border:1px solid var(--text-2)}
.div{width:1px;background:var(--line)}
.chips{width:188px;display:flex;flex-direction:column;gap:4px;justify-content:center}
.chip{display:flex;align-items:center;gap:8px;height:28px;padding:0 12px;background:var(--bg-1);border:1px solid var(--line);border-radius:8px;font-size:13px}
.chip:not(:disabled):hover{background:var(--bg-2)}
.chip svg{width:14px;height:14px;color:var(--text-2)}
.chip .lb{flex:1;display:flex;align-items:center;gap:8px;color:var(--text-2);text-align:left}
.chip .ct{font-size:15px;font-weight:600;font-variant-numeric:tabular-nums}
.chip .ct.z{color:var(--text-3);font-weight:400}
.lhead{display:flex;align-items:center;gap:12px;margin:24px 0 8px}
.lhead h2{font-size:15px;margin:0;font-weight:600}
.lhead .m{font-size:13px;color:var(--text-2)}
.pseg{display:inline-flex;background:var(--bg-0);border:1px solid var(--line);border-radius:6px;padding:2px}
.pseg button{height:26px;padding:0 10px;border-radius:4px;font-size:13px;color:var(--text-2);display:inline-grid}
.pseg button::after{content:attr(data-label);font-weight:600;height:0;visibility:hidden;overflow:hidden}
.pseg button.on{background:var(--bg-3);color:var(--text-1);font-weight:600}
.split{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;align-items:start}
.split.det{grid-template-columns:minmax(0,1fr) 360px}
.detail{position:sticky;top:16px;margin-top:66px}
.list{border-top:1px solid var(--line)}
.row{display:grid;align-items:center;gap:12px;min-height:44px;padding:6px 8px;border-bottom:1px solid var(--line);cursor:pointer}
.row:hover{background:var(--bg-2)}
summary{list-style:none}summary::-webkit-details-marker{display:none}
.rt{grid-template-columns:minmax(120px,200px) minmax(80px,1fr) 56px 56px 56px 16px}
.rp{grid-template-columns:minmax(0,1fr) 72px 72px 16px}
.rm{grid-template-columns:minmax(0,1fr) 96px 72px 16px}
.rc{grid-template-columns:96px minmax(0,1fr) 120px 16px}
.colh{display:grid;gap:12px;padding:0 8px 6px;font-size:12px;color:var(--text-2)}
.colh .r,.num{text-align:right}
.num{font-variant-numeric:tabular-nums}
.mono{font-family:var(--mono);font-size:13px}
.nm{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dim{color:var(--text-2)}
.sub{font-size:12px;color:var(--text-2);font-family:var(--sans)}
.sub.mono{font-family:var(--mono)}
.crm{color:var(--text-3)}
.mix{display:flex;gap:1px;height:8px;border-radius:4px;overflow:hidden}
.chev{width:16px;height:16px;color:var(--text-3);transition:transform .1s}
details[open]>summary .chev{transform:rotate(90deg)}
details[open]>summary.row{background:var(--bg-2);border:1px solid var(--line-strong);border-radius:8px 8px 0 0;margin:0 -8px;padding:6px 16px}
.inner{margin:0 -8px;background:var(--bg-1);border:1px solid var(--line-strong);border-top:0;border-radius:0 0 8px 8px;padding:4px 8px 8px}
.inner.nest{padding:0 16px 8px}
.srow{display:grid;grid-template-columns:16px minmax(0,1fr) 80px;gap:8px;align-items:center;width:100%;height:32px;padding:0 8px;border-radius:6px;text-align:left}
.srow:hover{background:var(--bg-2)}
.srow.sel,.row.sel{background:var(--accent-tint);box-shadow:inset 0 0 0 1px var(--accent-fill)}
.st{width:14px;height:14px;flex:none}
.st.f{color:var(--answered)}.st.p{color:var(--open)}.st.n{color:var(--text-2)}
.extra{display:none}.shown>.extra{display:block}.shown>.more{display:none}
.more{display:block;width:100%;text-align:left;padding:10px 8px;color:var(--text-2);font-size:13px;border-bottom:1px solid var(--line)}
.inner>.more{border-bottom:0}
.more:hover{background:var(--bg-2)}
.empty{color:var(--text-2);font-size:13px;margin:8px}
.dcard{background:var(--bg-1);border:1px solid var(--line);border-radius:8px;padding:16px}
.dcard .hd{display:flex;align-items:center;gap:8px}
.dcard .hd .mono{font-size:15px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
.pill{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border-radius:999px;font-size:12px;white-space:nowrap}
.pill.p{color:var(--open);background:#d299221f}.pill.f{color:var(--answered);background:#3fb9501f}.pill.n{color:var(--text-2);background:var(--bg-3)}
.pill.k{color:var(--text-2);background:var(--bg-3)}
.dsec{border-top:1px solid var(--line);margin-top:12px;padding-top:12px}
.dsec h3{display:flex;justify-content:space-between;font-size:13px;margin:0 0 6px;font-weight:600}
.dsec h3 span{font-variant-numeric:tabular-nums;color:var(--text-2);font-weight:400}
.prow{display:flex;align-items:center;gap:8px;width:calc(100% + 12px);height:28px;padding:0 6px;border-radius:6px;margin:0 -6px;text-align:left}
button.prow:hover{background:var(--bg-2)}
.prow .mono{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.prow .num{color:var(--text-2)}
.prow svg{width:14px;height:14px;color:var(--text-3)}
.dcard .links{display:flex;gap:8px;margin-top:8px;margin-left:-8px}
.dcard .crumbs{font-size:12px;color:var(--text-2);margin-top:2px}
.flash{animation:flash 1.2s}
@keyframes flash{from{box-shadow:inset 0 0 0 2px var(--accent-fill)}}
@media (max-width:900px){.split.det{grid-template-columns:minmax(0,1fr)}.detail{position:static;margin-top:0}}
@media (max-width:760px){
 .page{padding:16px}
 .ph{flex-wrap:wrap}.filters{flex-direction:column;gap:8px}.div{display:none}
 .cards{display:flex;flex-wrap:wrap;gap:4px}.chips{width:auto;flex-direction:row;flex-wrap:wrap;justify-content:flex-start;gap:4px}
 .card{flex-direction:row;align-items:center;min-height:28px;height:28px;padding:0 12px;gap:8px}.card .ct{font-size:15px;line-height:20px}.card .d{display:none}
 .lhead{flex-wrap:wrap}
 .rt{grid-template-columns:minmax(0,1fr) 40px 40px 40px 16px;row-gap:6px;padding:8px}.rt .mix{grid-column:1/-1;grid-row:2}.colh.rt span:nth-child(2){display:none}
 .rp{grid-template-columns:minmax(0,1fr) 56px 56px 16px}
 .rm{grid-template-columns:minmax(0,1fr) 72px 48px 16px}
 .rc{grid-template-columns:72px minmax(0,1fr) 16px}.rc .stc{grid-column:2;grid-row:2}.colh.rc span:nth-child(3){display:none}
}`;

// Switches views (grouping and filter), opens a style's card, jumps from a missed property to its row, shows the rest
// of a list.
const SCRIPT = `const page=document.getElementById('page'),split=document.getElementById('split');
const S={group:'type',filter:'all',style:null};
function show(){
 const want=S.group+':'+S.filter;
 const has=!!page.querySelector('[data-view="'+want+'"]');
 page.querySelectorAll('[data-view]').forEach(v=>{v.hidden=v.dataset.view!==(has?want:S.group+':all')});
 page.querySelectorAll('[data-f]').forEach(b=>{const on=b.dataset.f===S.filter;b.classList.toggle('on',on);b.setAttribute('aria-pressed',on)});
 page.querySelectorAll('[data-g]').forEach(b=>b.classList.toggle('on',b.dataset.g===S.group));
 page.querySelectorAll('[data-card]').forEach(c=>{c.hidden=c.dataset.card!==S.style});
 page.querySelectorAll('[data-style]').forEach(r=>r.classList.toggle('sel',r.dataset.style===S.style));
 split.classList.toggle('det',S.style!==null);
}
function reveal(el){
 for(let p=el.parentElement;p&&p!==page;p=p.parentElement){if(p.tagName==='DETAILS')p.open=true;if(p.classList.contains('extra'))p.parentElement.classList.add('shown')}
}
page.addEventListener('click',e=>{
 const t=e.target.closest('button,[data-style]');if(!t||t.disabled)return;
 if(t.dataset.g){S.group=t.dataset.g;show();return}
 if(t.dataset.f){const f=t.dataset.f;S.filter=(S.filter===f&&(f==='ours'||f==='changed'))?'all':f;show();return}
 if(t.hasAttribute('data-more')){t.parentElement.classList.add('shown');return}
 if(t.dataset.jump){
  S.group='prop';show();
  let row=page.querySelector('[data-view="prop:'+S.filter+'"]:not([hidden]) [data-prop="'+CSS.escape(t.dataset.jump)+'"]');
  if(!row){S.filter='all';show();row=page.querySelector('[data-view="prop:all"] [data-prop="'+CSS.escape(t.dataset.jump)+'"]')}
  if(row){reveal(row);row.open=true;const s=row.querySelector('summary');s.scrollIntoView({block:'center'});s.classList.remove('flash');void s.offsetWidth;s.classList.add('flash')}
  return}
 if(t.dataset.style){S.style=S.style===t.dataset.style?null:t.dataset.style;show()}
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.style!==null){S.style=null;show()}});`;
