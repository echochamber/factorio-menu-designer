// Stage 3: each style becomes a CSS class named after it. One adapter per property (or a few that belong together),
// in a registry that says which style types each supports. A property with no adapter for its style's type is
// reported, so the parity report shows what is left to add.
//
// The HTML a class expects (the kit's markup): one element per widget, carrying the style's class. States are
// classes as well as pseudo-classes, so a page can show one without a pointer: `hovered`, `clicked`, `selected`,
// `disabled`, and on a tab `locked`. A frame or flow is a column unless it has `data-direction="horizontal"`; a table's columns are
// `style="--fui-columns: 3"`; a progress bar's value is `style="--fui-value: 0.4"`. A frame's caption is
// `<div class="fui-header"><span class="fui-title">...</span><span class="fui-header-filler"></span></div>`.
import type { GamePath, StyleName } from './brand.js';
import { cssColour, toRgba } from './colour.js';
import { type DrawLayer, readLayer, sameBox, setLayers, spriteId } from './graphical-set.js';
import { compareStrings } from './json.js';
import { defaultParent, foldProperties } from './normalise.js';
import type { CompiledClass, CompiledKit, NormalisedStyles, SpriteSpec } from './schemas.js';

type Raw = Record<string, unknown>;

/** Style types the compiler draws. A style of another type is `no-adapter`. */
export const HANDLED_TYPES = [
  'button_style', 'checkbox_style', 'dropdown_style', 'empty_widget_style', 'flow_style', 'frame_style',
  'horizontal_flow_style', 'image_style', 'label_style', 'line_style', 'list_box_style', 'progressbar_style',
  'radiobutton_style', 'scroll_pane_style', 'slider_style', 'tab_style', 'tabbed_pane_style', 'table_style',
  'textbox_style', 'vertical_flow_style',
] as const;
const ALL = [...HANDLED_TYPES] as string[];
const CLICKABLE = ['button_style', 'tab_style'];
const FONTED = ['label_style', 'button_style', 'tab_style', 'progressbar_style', 'checkbox_style', 'radiobutton_style', 'textbox_style'];
const CONTAINERS = ['flow_style', 'frame_style', 'horizontal_flow_style', 'vertical_flow_style', 'scroll_pane_style', 'table_style', 'tabbed_pane_style', 'list_box_style'];
const DEDICATED_GSET_TYPES = new Set([
  'progressbar_style', 'checkbox_style', 'radiobutton_style', 'textbox_style',
  'dropdown_style', 'list_box_style', 'slider_style', 'line_style',
]);

const STATES = ['default', 'hovered', 'clicked', 'focused', 'selected', 'selected_hovered', 'selected_clicked', 'disabled', 'locked', 'locked_hovered'] as const;
type State = (typeof STATES)[number];
const STATE_SUFFIX: Record<State, string[]> = {
  default: [''],
  hovered: [':hover', '.hovered'],
  clicked: [':active', '.clicked'],
  focused: [':focus', '.focused'],
  selected: ['.selected'],
  selected_hovered: ['.selected:hover', '.selected.hovered'],
  selected_clicked: ['.selected:active', '.selected.clicked'],
  disabled: [':disabled', '.disabled'],
  locked: ['.locked'],
  locked_hovered: ['.locked:hover', '.locked.hovered'],
};

/**
 * A locked tab, a state of the kit's (the game has none): the unselected tab's look and hover with a dark grey label
 * (4.56:1 on the tab's rgb(143 143 143)), as the mod draws a tab not open yet (the design lead's call, 2026-11-28).
 */
const LOCKED_FONT_COLOUR = 'rgb(40 40 40)';

export interface Adapter {
  id: string;
  properties: string[];
  types: string[];
  /** Writes CSS for the properties it handles; returns parts it could not draw (as `<property>.<part>`). */
  compile(ctx: Ctx): string[] | void;
}

/** What an adapter writes into. */
export class Ctx {
  constructor(
    readonly selector: string,
    readonly type: string,
    readonly props: Raw,
    readonly kit: KitBuilder,
    readonly childTail = '',
  ) {}
  /** Adds declarations to the rule for `state` (and a pseudo-element, or a child selector). */
  add(state: State, decls: string[], tail = ''): void {
    const sel = STATE_SUFFIX[state].map((s) => `${this.selector}${s}${this.childTail}${tail}`).join(', ');
    this.kit.rule(sel, decls);
  }
  has(p: string): boolean {
    return this.props[p] !== undefined;
  }
  num(p: string): number | undefined {
    const v = this.props[p];
    return typeof v === 'number' ? v : undefined;
  }
}

/** Collects rules (in first-written order) and sprites while compiling. */
export class KitBuilder {
  readonly rules = new Map<string, string[]>();
  /** Rules many classes share, by their declarations: written first, one selector list each. */
  readonly shared = new Map<string, string[]>();
  readonly sprites: Record<string, SpriteSpec> = {};
  readonly faces: Record<string, string> = {};
  constructor(
    readonly styles: NormalisedStyles['styles'],
    readonly fonts: NormalisedStyles['fonts'],
    readonly tileset: GamePath,
    readonly defaultScale = 0.5,
  ) {}
  rule(selector: string, decls: string[]): void {
    const r = this.rules.get(selector);
    if (r) r.push(...decls);
    else this.rules.set(selector, [...decls]);
  }
  share(selector: string, decls: string[]): void {
    const k = decls.join(';');
    const r = this.shared.get(k);
    if (r) r.push(selector);
    else this.shared.set(k, [selector]);
  }
  sprite(spec: SpriteSpec): string {
    const id = spriteId(spec);
    this.sprites[id] = spec;
    return id;
  }
  face(family: string): string {
    return (this.faces[family] ??= `fui-${family}`);
  }
  css(): string {
    const out: string[] = [];
    for (const [decls, sels] of this.shared) out.push(`${sels.join(',')}{${decls}}`);
    for (const [sel, decls] of this.rules) {
      // A later declaration of the same property wins; keep only it, in place of the first.
      const seen = new Map<string, string>();
      for (const d of decls) {
        const k = d.slice(0, d.indexOf(':'));
        seen.delete(k);
        seen.set(k, d);
      }
      out.push(`${sel}{${[...seen.values()].join(';')}}`);
    }
    return `${out.join('\n')}\n`;
  }
}

const px = (n: number) => (n === 0 ? '0' : `${Math.round(n * 1000) / 1000}px`);
const on = (v: unknown) => v === 'on' || v === 'stretch_and_expand';
const ALIGN: Record<string, string> = { left: 'flex-start', top: 'flex-start', center: 'center', right: 'flex-end', bottom: 'flex-end' };

/** Whether the widget lays its children out in a row. Frames and generic flows follow their markup. */
const isRow = (type: string) =>
  type === 'horizontal_flow_style' || type === 'checkbox_style' || type === 'radiobutton_style' || type === 'slider_style';

// The adapters.

const box: Adapter = {
  id: 'size',
  properties: ['size', 'width', 'height', 'minimal_width', 'maximal_width', 'minimal_height', 'maximal_height', 'natural_size', 'natural_width', 'natural_height'],
  types: ALL,
  compile(c) {
    const d: string[] = [];
    const nat = c.props.natural_size !== undefined ? pairOf(c.props.natural_size) : null;
    const nw = c.num('natural_width') ?? nat?.[0];
    const nh = c.num('natural_height') ?? nat?.[1];
    if (nw !== undefined && !on(c.props.horizontally_stretchable)) d.push(`width:${px(nw)}`);
    if (nh !== undefined && !on(c.props.vertically_stretchable)) d.push(`height:${px(nh)}`);
    const size = c.props.size !== undefined ? pairOf(c.props.size) : null;
    const fixed = (axis: 'width' | 'height', v: number | undefined) => {
      if (v === undefined) return;
      d.push(`${axis}:${px(v)}`, `min-${axis}:${px(v)}`, `max-${axis}:${px(v)}`);
    };
    fixed('width', size?.[0]);
    fixed('height', size?.[1]);
    fixed('width', c.num('width'));
    fixed('height', c.num('height'));
    const mw = c.num('minimal_width');
    const xw = c.num('maximal_width');
    const mh = c.num('minimal_height');
    const xh = c.num('maximal_height');
    if (mw !== undefined) d.push(`min-width:${px(mw)}`);
    if (xw !== undefined) d.push(`max-width:${px(xw)}`);
    if (mh !== undefined) d.push(`min-height:${px(mh)}`);
    if (xh !== undefined) d.push(`max-height:${px(xh)}`);
    if (d.length) c.add('default', d);
  },
};

const sides = (c: Ctx, all: string, prefix: string, css: string): string[] => {
  const d: string[] = [];
  const v = c.num(all);
  if (v !== undefined) d.push(`${css}:${px(v)}`);
  for (const s of ['top', 'right', 'bottom', 'left']) {
    const n = c.num(`${s}_${prefix}`);
    if (n !== undefined) d.push(`${css}-${s}:${px(n)}`);
  }
  return d;
};

const padding: Adapter = {
  id: 'padding',
  properties: ['padding', 'top_padding', 'right_padding', 'bottom_padding', 'left_padding'],
  types: ALL.filter((t) => t !== 'dropdown_style'),
  compile(c) {
    const d = sides(c, 'padding', 'padding', 'padding');
    if (d.length) c.add('default', d);
  },
};

const margin: Adapter = {
  id: 'margin',
  properties: ['margin', 'top_margin', 'right_margin', 'bottom_margin', 'left_margin'],
  types: ALL,
  compile(c) {
    const d = sides(c, 'margin', 'margin', 'margin');
    if (d.length) c.add('default', d);
  },
};

const cells: Adapter = {
  id: 'cell-padding',
  properties: ['cell_padding', 'top_cell_padding', 'right_cell_padding', 'bottom_cell_padding', 'left_cell_padding'],
  types: ['table_style'],
  compile(c) {
    const d = sides(c, 'cell_padding', 'cell_padding', 'padding');
    if (d.length) c.add('default', d, ' > *');
  },
};

// Stretching: a container tells its children which axis is its main one (custom properties on `> *`), and a
// stretchable child grows along it or fills across it.
const stretch: Adapter = {
  id: 'stretch',
  properties: ['horizontally_stretchable', 'vertically_stretchable', 'horizontally_squashable', 'vertically_squashable'],
  types: ALL,
  compile(c) {
    const h = on(c.props.horizontally_stretchable);
    const v = on(c.props.vertically_stretchable);
    const d: string[] = [];
    if (h && v) d.push('flex-grow:1', 'align-self:stretch');
    else if (h) d.push('flex-grow:var(--fui-row,0)', 'align-self:var(--fui-h-cross,auto)');
    else if (v) d.push('flex-grow:var(--fui-column,0)', 'align-self:var(--fui-v-cross,auto)');
    if (on(c.props.horizontally_squashable) || on(c.props.vertically_squashable)) d.push('flex-shrink:1', 'min-width:0', 'min-height:0');
    if (d.length) c.add('default', d);
  },
};

const align: Adapter = {
  id: 'align',
  properties: ['horizontal_align', 'vertical_align'],
  types: ALL,
  compile(c) {
    const h = c.props.horizontal_align as string | undefined;
    const v = c.props.vertical_align as string | undefined;
    if (c.type === 'label_style') {
      const d: string[] = [];
      if (h) d.push(`text-align:${h}`);
      if (v) d.push(`justify-content:${ALIGN[v]}`);
      if (d.length) c.add('default', d);
      return;
    }
    if (c.type === 'table_style') {
      const d: string[] = [];
      if (h) d.push(`justify-items:${ALIGN[h] === 'flex-start' ? 'start' : ALIGN[h] === 'flex-end' ? 'end' : 'center'}`);
      if (v) d.push(`align-items:${ALIGN[v] === 'flex-start' ? 'start' : ALIGN[v] === 'flex-end' ? 'end' : 'center'}`);
      if (d.length) c.add('default', d);
      return;
    }
    const row = isRow(c.type) || CLICKABLE.includes(c.type);
    const d: string[] = [];
    if (row) {
      if (h) d.push(`justify-content:${ALIGN[h]}`, `text-align:${h}`);
      if (v) d.push(`align-items:${ALIGN[v]}`);
    } else {
      if (h) d.push(`align-items:${ALIGN[h]}`, `text-align:${h}`);
      if (v) d.push(`justify-content:${ALIGN[v]}`);
    }
    if (d.length) c.add('default', d);
    if (!row && CONTAINERS.includes(c.type) && c.type !== 'vertical_flow_style') {
      const r: string[] = [];
      if (h) r.push(`justify-content:${ALIGN[h]}`);
      if (v) r.push(`align-items:${ALIGN[v]}`);
      if (r.length) c.add('default', r, '[data-direction=horizontal]');
    }
  },
};

const spacing: Adapter = {
  id: 'spacing',
  properties: ['horizontal_spacing', 'vertical_spacing'],
  types: ['flow_style', 'horizontal_flow_style', 'vertical_flow_style', 'table_style', 'tabbed_pane_style'],
  compile(c) {
    const missed: string[] = [];
    const h = c.props.horizontal_spacing;
    const d: string[] = [];
    if (typeof h === 'number') d.push(`column-gap:${px(h)}`);
    else if (h !== undefined) missed.push('horizontal_spacing.per-column');
    const v = c.num('vertical_spacing');
    if (v !== undefined) d.push(`row-gap:${px(v)}`);
    if (d.length) c.add('default', d);
    return missed;
  },
};

const font: Adapter = {
  id: 'font',
  properties: ['font'],
  types: FONTED,
  compile(c) {
    const f = c.kit.fonts[String(c.props.font)];
    if (!f) return ['font'];
    c.add('default', [`font-family:"${c.kit.face(f.family)}"`, `font-size:${px(f.size)}`, 'font-weight:normal']);
  },
};

const fontColour: Adapter = {
  id: 'font-colour',
  properties: ['font_color', 'default_font_color', 'hovered_font_color', 'clicked_font_color', 'disabled_font_color', 'selected_font_color',
    'selected_hovered_font_color', 'selected_clicked_font_color', 'parent_hovered_font_color'],
  types: FONTED,
  compile(c) {
    const missed: string[] = [];
    const set = (state: State, p: string) => {
      if (c.props[p] === undefined) return;
      const rgba = toRgba(c.props[p]);
      if (!rgba) { missed.push(p); return; }
      c.add(state, [`color:${cssColour(rgba)}`]);
    };
    set('default', 'font_color');
    set('default', 'default_font_color');
    if (CLICKABLE.includes(c.type) || c.type === 'label_style') {
      set('hovered', 'hovered_font_color');
      set('clicked', 'clicked_font_color');
      set('selected', 'selected_font_color');
      set('selected_hovered', 'selected_hovered_font_color');
      set('selected_clicked', 'selected_clicked_font_color');
    }
    if (CLICKABLE.includes(c.type) || c.type === 'label_style' || c.type === 'checkbox_style' || c.type === 'radiobutton_style' || c.type === 'textbox_style') {
      set('disabled', 'disabled_font_color');
    }
    const ph = toRgba(c.props.parent_hovered_font_color);
    if (ph && !c.selector.includes(' > .fui-title')) {
      c.kit.rule(`:is(button:hover, button.hovered) > ${c.selector}`, [`color:${cssColour(ph)}`]);
    }
    return missed;
  },
};

const singleLine: Adapter = {
  id: 'text-wrap',
  properties: ['single_line'],
  types: ['label_style'],
  compile(c) {
    c.add('default', [c.props.single_line === false ? 'white-space:normal' : 'white-space:nowrap']);
  },
};

/** Draws one state's layers: the first inner layer on the element itself, the rest on ::before and ::after. */
function drawLayers(c: Ctx, state: State, layers: DrawLayer[], prop: string, missed: string[], freeAfter = true): void {
  const slots: (DrawLayer | null)[] = [null, null, null];
  const ids: (string | null)[] = [null, null, null];
  let next = 0;
  for (const layer of layers) {
    const inner = layer.outset.every((o) => o === 0);
    if (next === 0 && !inner) next = 1;
    const last = next - 1;
    if (next >= (freeAfter ? 3 : 2)) {
      const prev = slots[last];
      if (prev && sameBox(prev, layer)) {
        // Same box and slices: draw this one over the last in one sprite.
        const over = c.kit.sprite(layer.sprite);
        const merged = { ...prev.sprite, over };
        slots[last] = { ...prev, sprite: merged };
        ids[last] = c.kit.sprite(merged);
      } else missed.push(`${prop}.${layer.role}`);
      continue;
    }
    slots[next] = layer;
    ids[next] = c.kit.sprite(layer.sprite);
    next++;
  }
  const decls = (l: DrawLayer | null, id: string | null): string[] => (l && id ? [borderImage(l, id)] : ['border-image:none']);
  c.add(state, decls(slots[0]!, ids[0]!));
  for (const [i, tail] of [[1, '::before'], [2, '::after']] as const) {
    if (i === 2 && !freeAfter) continue;
    const l = slots[i];
    if (!l) { c.add(state, ['content:none'], tail); continue; }
    c.add(state, [
      "content:''",
      `inset:${four(l.outset.map((o) => px(-o)))}`,
      ...decls(l, ids[i]!),
    ], tail);
  }
}

const four = (v: string[]) => (v.every((x) => x === v[0]) ? v[0]! : v[0] === v[2] && v[1] === v[3] ? `${v[0]} ${v[1]}` : v.join(' '));

/** One layer as a border-image shorthand: the sprite, its slices, their widths on screen and how the edges repeat. */
function borderImage(l: DrawLayer, id: string): string {
  return `border-image:var(--fui-s-${id}) ${four(l.slice.map(String))}${l.fill ? ' fill' : ''} / ${four(l.width.map(px))} ${l.repeat}`;
}

// In the order the rules must come, so a later state wins over an earlier one (disabled last).
const GSET_STATE: Record<string, State> = {
  default_graphical_set: 'default', hovered_graphical_set: 'hovered', clicked_graphical_set: 'clicked', selected_graphical_set: 'selected',
  selected_hovered_graphical_set: 'selected_hovered', selected_clicked_graphical_set: 'selected_clicked', disabled_graphical_set: 'disabled',
};

const graphicalSet: Adapter = {
  id: 'graphical-set',
  properties: ['graphical_set', 'background_graphical_set', ...Object.keys(GSET_STATE)],
  types: ALL.filter((t) => !DEDICATED_GSET_TYPES.has(t)),
  compile(c) {
    const missed: string[] = [];
    const read = (prop: string): DrawLayer[] => {
      const out: DrawLayer[] = [];
      for (const { role, layer } of setLayers(c.props[prop])) {
        const m: string[] = [];
        const l = readLayer(role, layer, c.kit.tileset, m, c.kit.defaultScale);
        for (const k of m) missed.push(`${prop}.${role}.${k}`);
        if (l) out.push(l);
      }
      return out;
    };
    const plain = [...read('background_graphical_set'), ...read('graphical_set')];
    if (plain.length) drawLayers(c, 'default', plain, 'graphical_set', missed);
    let selectedLayers: DrawLayer[] | null = null;
    for (const [prop, state] of Object.entries(GSET_STATE)) {
      if (!c.has(prop)) continue;
      const layers = read(prop);
      if (prop === 'selected_graphical_set') selectedLayers = layers;
      drawLayers(c, state, layers, prop, missed);
      if (prop === 'default_graphical_set' && c.type === 'button_style') {
        const base = layers.find((l) => l.role === 'base');
        if (base) {
          const extra: string[] = [];
          if (base.width[1] > 8) extra.push(`padding-right:${px((c.num('right_padding') ?? c.num('padding') ?? 0) + base.width[1])}`);
          if (base.width[3] > 8) extra.push(`padding-left:${px((c.num('left_padding') ?? c.num('padding') ?? 0) + base.width[3])}`);
          if (extra.length) c.add('default', extra);
        }
      }
    }
    if (c.type === 'tab_style' && selectedLayers) {
      if (!c.has('selected_hovered_graphical_set')) {
        drawLayers(c, 'selected_hovered', selectedLayers, 'selected_graphical_set', missed);
      }
      if (!c.has('selected_clicked_graphical_set')) {
        drawLayers(c, 'selected_clicked', selectedLayers, 'selected_graphical_set', missed);
      }
    }
    // Last, so it wins over the pointer's states.
    if (c.type === 'tab_style' && c.has('default_graphical_set')) {
      drawLayers(c, 'locked', read('default_graphical_set'), 'default_graphical_set', missed);
      c.add('locked', [`color:${LOCKED_FONT_COLOUR}`]);
      if (c.has('hovered_graphical_set')) drawLayers(c, 'locked_hovered', read('hovered_graphical_set'), 'hovered_graphical_set', missed);
      c.add('locked_hovered', [`color:${LOCKED_FONT_COLOUR}`]);
    }
    return missed;
  },
};

const progress: Adapter = {
  id: 'progressbar',
  properties: ['bar', 'bar_background', 'bar_width', 'color'],
  types: ['progressbar_style'],
  compile(c) {
    const missed: string[] = [];
    const back: DrawLayer[] = [];
    for (const { role, layer } of setLayers(c.props.bar_background)) {
      const m: string[] = [];
      const l = readLayer(role, layer, c.kit.tileset, m, c.kit.defaultScale);
      for (const k of m) missed.push(`bar_background.${role}.${k}`);
      if (l) back.push(l);
    }
    drawLayers(c, 'default', back, 'bar_background', missed, false);
    const w = c.num('bar_width');
    if (w !== undefined) c.add('default', [`height:${px(w)}`, `min-height:${px(w)}`]);
    const colour = toRgba(c.props.color) ?? [1, 1, 1, 1];
    const bar = setLayers(c.props.bar)[0];
    if (!bar) return missed;
    const m: string[] = [];
    const l = readLayer('base', bar.layer, c.kit.tileset, m, c.kit.defaultScale);
    for (const k of m) missed.push(`bar.${k}`);
    if (!l) return missed;
    const t = l.sprite.tint;
    const sprite = { ...l.sprite, tint: [t[0] * colour[0], t[1] * colour[1], t[2] * colour[2], t[3] * colour[3]] as typeof t };
    const id = c.kit.sprite(sprite);
    c.add('default', [
      "content:''", 'position:absolute', 'pointer-events:none', 'left:0', 'top:0', 'bottom:0', 'width:calc(var(--fui-value, 0) * 100%)',
      'z-index:0', borderImage(l, id),
    ], '::after');
    return missed;
  },
};

// Nested styles: compiled like a style of their own type, under a child selector.
const NESTED_PART: Record<string, string> = {
  title_style: ' > .fui-header > .fui-title',
  header_flow_style: ' > .fui-header',
  header_filler_style: ' > .fui-header > .fui-header-filler',
};

function resolveNested(kit: KitBuilder, value: unknown): Raw | null {
  if (typeof value === 'string') return (kit.styles[value as StyleName]?.properties as Raw) ?? null;
  if (!value || typeof value !== 'object') return null;
  const v = value as Raw;
  const parent = typeof v.parent === 'string' ? v.parent : defaultParent(kit.styles as unknown as Raw, null, String(v.type));
  if (parent) {
    const up = kit.styles[parent as StyleName];
    if (up) return foldProperties(up.properties as Raw, v);
  }
  const { parent: _p, ...own } = v;
  return own;
}

const frameHeader: Adapter = {
  id: 'frame-header',
  properties: Object.keys(NESTED_PART),
  types: ['frame_style'],
  compile(c) {
    const missed: string[] = [];
    for (const [prop, tail] of Object.entries(NESTED_PART)) {
      const spec = resolveNested(c.kit, c.props[prop]);
      if (!spec) continue;
      const r = compileStyle(new Ctx(`${c.selector}${tail}`, String(spec.type), spec, c.kit));
      for (const m of r.missed) missed.push(`${prop}.${m}`);
    }
    return missed;
  },
};

// A frame or scroll pane lays its children out with its vertical flow style (or its horizontal one when the markup
// says so).
const NESTED_FLOW_KEYS = new Set(['type', 'parent', 'vertical_spacing', 'horizontal_spacing', 'horizontal_align', 'vertical_align']);
const nestedFlow: Adapter = {
  id: 'nested-flow',
  properties: ['vertical_flow_style', 'horizontal_flow_style'],
  types: ['frame_style', 'scroll_pane_style'],
  compile(c) {
    const missed: string[] = [];
    for (const [prop, tail, row] of [['vertical_flow_style', '', false], ['horizontal_flow_style', '[data-direction=horizontal]', true]] as const) {
      const spec = resolveNested(c.kit, c.props[prop]);
      if (!spec) continue;
      const d: string[] = [];
      const gap = row ? spec.horizontal_spacing : spec.vertical_spacing;
      if (typeof gap === 'number') d.push(`gap:${px(gap)}`);
      const h = spec.horizontal_align as string | undefined;
      const v = spec.vertical_align as string | undefined;
      if (row) {
        if (h) d.push(`justify-content:${ALIGN[h]}`);
        if (v) d.push(`align-items:${ALIGN[v]}`);
      } else {
        if (h) d.push(`align-items:${ALIGN[h]}`);
        if (v) d.push(`justify-content:${ALIGN[v]}`);
      }
      if (d.length) c.add('default', d, tail);
      for (const k of Object.keys(spec)) if (!NESTED_FLOW_KEYS.has(k)) missed.push(`${prop}.${k}`);
    }
    return missed;
  },
};

const imageFit: Adapter = {
  id: 'image-fit',
  properties: ['stretch_image_to_widget_size'],
  types: ['image_style'],
  compile(c) {
    if (c.props.stretch_image_to_widget_size === true) c.add('default', ['width:100%', 'height:100%'], ' > .fui-icon');
  },
};

const clickedOffset: Adapter = {
  id: 'clicked-offset',
  properties: ['clicked_vertical_offset'],
  types: CLICKABLE,
  compile(c) {
    const o = c.num('clicked_vertical_offset');
    if (o) c.add('clicked', [`translate:0 ${px(o)}`], ' > *');
  },
};

const emptyBorder: Adapter = {
  id: 'border',
  properties: ['border'],
  types: ['frame_style', 'table_style'],
  compile(c) {
    const b = c.props.border;
    if (b && typeof b === 'object' && Object.keys(b).length) return ['border'];
  },
};

const tabbedPane: Adapter = {
  id: 'tabbed-pane',
  properties: ['tab_container', 'tab_content_frame'],
  types: ['tabbed_pane_style'],
  compile(c) {
    const missed: string[] = [];
    for (const [prop, tail] of [['tab_container', ' > .fui-tabs'], ['tab_content_frame', ' > .fui-tab-content']] as const) {
      const spec = resolveNested(c.kit, c.props[prop]);
      if (!spec) continue;
      const r = compileStyle(new Ctx(`${c.selector}${tail}`, String(spec.type), spec, c.kit));
      for (const m of r.missed) missed.push(`${prop}.${m}`);
    }
    c.kit.rule(`${c.selector} > .fui-tabs`, ['isolation:auto', 'position:relative', 'grid-auto-flow:column', 'justify-content:start', 'align-items:end']);
    c.kit.rule(`${c.selector} > .fui-tab-content`, ['position:relative', 'z-index:1']);
    c.kit.rule(`${c.selector} > .fui-tabs > *`, ['position:relative', 'z-index:0']);
    c.kit.rule(`${c.selector} > .fui-tabs > .selected`, ['z-index:2', 'margin-bottom:-4px']);
    return missed;
  },
};

const tabSelectedHeight: Adapter = {
  id: 'tab-selected-height',
  properties: ['increase_height_when_selected'],
  types: ['tab_style'],
  compile(c) {
    if (c.props.increase_height_when_selected !== true) return;
    const topPad = c.num('top_padding') ?? c.num('padding') ?? 0;
    const botPad = c.num('bottom_padding') ?? c.num('padding') ?? 0;
    c.add('selected', [`padding-top:${px(topPad + 2)}`, `padding-bottom:${px(botPad + 4)}`]);
  },
};

function drawSet(c: Ctx, state: State, prop: string, missed: string[], freeAfter = true): void {
  const layers: DrawLayer[] = [];
  for (const { role, layer } of setLayers(c.props[prop])) {
    const m: string[] = [];
    const l = readLayer(role, layer, c.kit.tileset, m, c.kit.defaultScale);
    for (const k of m) missed.push(`${prop}.${role}.${k}`);
    if (l) layers.push(l);
  }
  drawLayers(c, state, layers, prop, missed, freeAfter);
}

const textbox: Adapter = {
  id: 'textbox',
  properties: ['default_background', 'active_background', 'disabled_background', 'selection_background_color'],
  types: ['textbox_style'],
  compile(c) {
    const missed: string[] = [];
    if (c.has('default_background')) drawSet(c, 'default', 'default_background', missed);
    if (c.has('active_background')) drawSet(c, 'focused', 'active_background', missed);
    if (c.has('disabled_background')) drawSet(c, 'disabled', 'disabled_background', missed);
    const lp = Math.max(c.num('left_padding') ?? c.num('padding') ?? 0, 6);
    const rp = Math.max(c.num('right_padding') ?? c.num('padding') ?? 0, 6);
    const extra = [`padding-left:${px(lp)}`, `padding-right:${px(rp)}`];
    if (c.num('height') === undefined && c.num('minimal_height') !== undefined) {
      extra.push(`height:${px(c.num('minimal_height')!)}`, 'line-height:1');
    }
    c.add('default', extra);
    const sel = toRgba(c.props.selection_background_color);
    if (sel) c.kit.rule(`${c.selector}::selection`, [`background:${cssColour(sel)}`]);
    return missed;
  },
};

const checkable: Adapter = {
  id: 'checkable',
  properties: [...Object.keys(GSET_STATE), 'checkmark', 'disabled_checkmark', 'text_padding'],
  types: ['checkbox_style', 'radiobutton_style'],
  compile(c) {
    const missed: string[] = [];
    const tp = c.num('text_padding');
    if (tp !== undefined) c.add('default', [`gap:${px(tp)}`]);

    // Size the indicator box from the first base layer at its sprite scale (14px checkbox, 12px radiobutton).
    const firstBase = setLayers(c.props.default_graphical_set).find((l) => l.role === 'base')?.layer;
    const baseSize = firstBase && pairOf(firstBase.size);
    const baseScale = Number(firstBase?.scale ?? c.kit.defaultScale);
    const boxW = baseSize ? Math.round(baseSize[0] * baseScale) : 14;
    const boxH = baseSize ? Math.round(baseSize[1] * baseScale) : 14;
    c.add('default', [
      'position:relative', 'flex-shrink:0', 'display:inline-block',
      `width:${px(boxW)}`, `height:${px(boxH)}`, 'border:0 solid transparent',
    ], ' > .fui-check-box');
    c.kit.share(`${c.selector} > .fui-check-box::before`, ['position:absolute', 'pointer-events:none', 'z-index:-1']);

    const boxCtx = new Ctx(c.selector, c.type, c.props, c.kit, ' > .fui-check-box');
    for (const [prop, state] of Object.entries(GSET_STATE)) {
      if (c.has(prop)) drawSet(boxCtx, state, prop, missed, false);
    }

    for (const [prop, state] of [['checkmark', 'selected'], ['disabled_checkmark', 'disabled']] as const) {
      if (!c.props[prop] || typeof c.props[prop] !== 'object') continue;
      const m: string[] = [];
      const l = readLayer('base', c.props[prop] as Raw, c.kit.tileset, m, c.kit.defaultScale);
      for (const k of m) missed.push(`${prop}.${k}`);
      if (!l) continue;
      const id = c.kit.sprite(l.sprite);
      const sel = state === 'selected'
        ? `${c.selector}.selected > .fui-check-box::after`
        : `${c.selector}.selected:disabled > .fui-check-box::after, ${c.selector}.selected.disabled > .fui-check-box::after`;
      c.kit.rule(sel, [
        "content:''", 'position:absolute', 'inset:0', 'pointer-events:none', 'z-index:1',
        `background:var(--fui-s-${id}) center/100% 100% no-repeat`,
      ]);
    }
    return missed;
  },
};

const listBox: Adapter = {
  id: 'list-box',
  properties: ['scroll_pane_style', 'item_style'],
  types: ['list_box_style'],
  compile(c) {
    const missed: string[] = [];
    const sp = resolveNested(c.kit, c.props.scroll_pane_style);
    if (sp) {
      const r = compileStyle(new Ctx(c.selector, String(sp.type), sp, c.kit));
      for (const m of r.missed) missed.push(`scroll_pane_style.${m}`);
    }
    const item = resolveNested(c.kit, c.props.item_style);
    if (item) {
      const r = compileStyle(new Ctx(`${c.selector} > .fui-list-item`, String(item.type), item, c.kit));
      for (const m of r.missed) missed.push(`item_style.${m}`);
    }
    return missed;
  },
};

const dropdown: Adapter = {
  id: 'dropdown',
  properties: ['button_style', 'list_box_style', 'icon', 'selector_and_title_spacing', 'padding', 'top_padding', 'right_padding', 'bottom_padding', 'left_padding'],
  types: ['dropdown_style'],
  compile(c) {
    const missed: string[] = [];
    const btn = resolveNested(c.kit, c.props.button_style);
    const btnSel = `${c.selector} > .fui-dropdown-btn`;
    if (btn) {
      const r = compileStyle(new Ctx(btnSel, String(btn.type), btn, c.kit));
      for (const m of r.missed) missed.push(`button_style.${m}`);
    }
    const padRules: string[] = ['justify-content:space-between', 'width:100%'];
    const gap = c.num('selector_and_title_spacing');
    if (gap !== undefined) padRules.push(`gap:${px(gap)}`);
    for (const s of ['top', 'right', 'bottom', 'left'] as const) {
      const pv = c.num(`${s}_padding`) ?? c.num('padding');
      if (pv !== undefined) padRules.push(`padding-${s}:${px(Math.max(0, pv))}`);
    }
    c.kit.rule(btnSel, padRules);

    if (c.props.icon && typeof c.props.icon === 'object') {
      const m: string[] = [];
      const iconLayer = readLayer('base', c.props.icon as Raw, c.kit.tileset, m, c.kit.defaultScale);
      for (const k of m) missed.push(`icon.${k}`);
      if (iconLayer) {
        const id = c.kit.sprite(iconLayer.sprite);
        c.kit.rule(`${btnSel} > .fui-dropdown-arrow`, [
          'display:inline-block', 'flex-shrink:0', 'width:16px', 'height:16px',
          `background:var(--fui-s-${id}) center/contain no-repeat`,
        ]);
      }
    }

    const lb = resolveNested(c.kit, c.props.list_box_style);
    if (lb) {
      const popupSel = `${c.selector} > .fui-dropdown-popup`;
      const sp = resolveNested(c.kit, lb.scroll_pane_style);
      if (sp) {
        const r = compileStyle(new Ctx(popupSel, String(sp.type), sp, c.kit));
        for (const m of r.missed) missed.push(`list_box_style.scroll_pane_style.${m}`);
      }
      const mh = typeof lb.maximal_height === 'number' ? lb.maximal_height : undefined;
      const popupRules = [
        'position:absolute', 'left:0', 'top:100%', 'min-width:100%', 'z-index:60',
        'overflow-x:hidden', 'overflow-y:auto', 'box-shadow:0 6px 18px rgb(0 0 0 / 0.72)',
      ];
      if (mh !== undefined) popupRules.push(`max-height:${px(mh)}`);
      c.kit.rule(popupSel, popupRules);
      c.kit.rule(`${popupSel}::before`, ['content:none']);
      const item = resolveNested(c.kit, lb.item_style);
      if (item) {
        const optSel = `${popupSel} > .fui-dropdown-opt`;
        const r = compileStyle(new Ctx(optSel, String(item.type), item, c.kit));
        for (const m of r.missed) missed.push(`list_box_style.item_style.${m}`);
        c.kit.rule(optSel, ['justify-content:flex-start', 'width:100%', 'white-space:nowrap']);
      }
    }
    return missed;
  },
};

const slider: Adapter = {
  id: 'slider',
  properties: ['empty_bar', 'empty_bar_disabled', 'full_bar', 'full_bar_disabled', 'button'],
  types: ['slider_style'],
  compile(c) {
    const missed: string[] = [];
    const trackSel = `${c.selector} > .fui-slider-track`;
    const fillSel = `${trackSel} > .fui-slider-fill`;
    const thumbSel = `${trackSel} > .fui-slider-thumb`;

    c.kit.rule(trackSel, ['position:relative', 'flex:1 1 auto', 'height:8px', 'display:flex', 'align-items:center', 'cursor:pointer', 'touch-action:none']);
    c.kit.share(`${trackSel}::before`, ['position:absolute', 'pointer-events:none', 'z-index:-1']);
    c.kit.rule(fillSel, ['position:absolute', 'left:0', 'top:0', 'bottom:0', 'width:calc(10px + var(--fui-value, 0) * (100% - 20px))', 'pointer-events:none', 'z-index:0']);

    if (c.has('empty_bar')) drawSet(new Ctx(trackSel, c.type, c.props, c.kit), 'default', 'empty_bar', missed, false);
    if (c.has('empty_bar_disabled')) drawSet(new Ctx(c.selector, c.type, c.props, c.kit, ' > .fui-slider-track'), 'disabled', 'empty_bar_disabled', missed, false);
    if (c.has('full_bar')) drawSet(new Ctx(fillSel, c.type, c.props, c.kit), 'default', 'full_bar', missed, false);
    if (c.has('full_bar_disabled')) drawSet(new Ctx(c.selector, c.type, c.props, c.kit, ' > .fui-slider-track > .fui-slider-fill'), 'disabled', 'full_bar_disabled', missed, false);

    const btn = resolveNested(c.kit, c.props.button);
    if (btn) {
      const r = compileStyle(new Ctx(thumbSel, String(btn.type), btn, c.kit));
      for (const m of r.missed) missed.push(`button.${m}`);
      // Route parent slider hover/active/disabled states onto the thumb sprite too.
      const btnParentCtx = new Ctx(c.selector, String(btn.type), btn, c.kit, ' > .fui-slider-track > .fui-slider-thumb');
      for (const [prop, state] of [['hovered_graphical_set', 'hovered'], ['clicked_graphical_set', 'clicked'], ['disabled_graphical_set', 'disabled']] as const) {
        if (btn[prop] !== undefined) drawSet(btnParentCtx, state, prop, missed, false);
      }
      c.kit.rule(thumbSel, [
        'position:absolute', 'top:50%', 'left:calc(10px + var(--fui-value, 0) * (100% - 20px))',
        'transform:translate(-50%, -50%)', 'pointer-events:auto', 'cursor:grab', 'touch-action:none', 'z-index:2',
      ]);
      c.kit.rule(`${c.selector}.clicked > .fui-slider-track > .fui-slider-thumb`, ['cursor:grabbing']);
    }
    return missed;
  },
};

const lineBorder: Adapter = {
  id: 'line-border',
  properties: ['border'],
  types: ['line_style'],
  compile(c) {
    const b = c.props.border as Raw | undefined;
    if (!b || typeof b !== 'object') return;
    const missed: string[] = [];
    for (const [key, cls, horiz] of [
      ['horizontal_line', '.fui-line-h', true],
      ['vertical_line', '.fui-line-v', false],
    ] as const) {
      const raw = b[key];
      if (!raw || typeof raw !== 'object') continue;
      const m: string[] = [];
      const l = readLayer('base', raw as Raw, c.kit.tileset, m, c.kit.defaultScale);
      for (const k of m) missed.push(`border.${key}.${k}`);
      if (!l) continue;
      const id = c.kit.sprite(l.sprite);
      const layerScale = Number((raw as Raw).scale ?? c.kit.defaultScale);
      const part = l.sprite.parts[4];
      const thickness = px(Math.max(1, Math.round((horiz ? (part?.h ?? 8) : (part?.w ?? 8)) * layerScale)));
      const bgCss = horiz
        ? ['width:100%', `height:${thickness}`, 'background-repeat:repeat-x', 'background-position:center', `background-size:auto ${thickness}`]
        : [`width:${thickness}`, 'height:auto', 'align-self:stretch', 'background-repeat:repeat-y', 'background-position:center', `background-size:${thickness} auto`];
      c.kit.rule(`${c.selector}${cls}`, [...bgCss, `background-image:var(--fui-s-${id})`]);
    }
    return missed;
  },
};

/** Properties the kit deliberately does not draw, grouped by why. They are reported under these adapters. */
const skip = (id: string, types: string[], properties: string[]): Adapter => ({ id, properties, types, compile() {} });

export const ADAPTERS: Adapter[] = [
  box, padding, margin, cells, stretch, align, spacing, font, fontColour, singleLine, graphicalSet, progress, frameHeader,
  nestedFlow, imageFit, clickedOffset, emptyBorder, tabbedPane, tabSelectedHeight, textbox, checkable, listBox, dropdown, slider, lineBorder,
  skip('skip:behaviour', ALL, ['ignored_by_search', 'never_hide_by_search', 'left_click_sound', 'opened_sound', 'tooltip', 'drag_by_title',
    'use_header_filler', 'effect', 'effect_opacity', 'extra_padding_when_activated', 'extra_top_padding_when_activated',
    'extra_right_padding_when_activated', 'extra_top_margin_when_activated', 'extra_left_margin_when_activated',
    'extra_right_margin_when_activated', 'dont_force_clipping_rect_for_contents', 'game_controller_hovered_font_color',
    'game_controller_selected_hovered_graphical_set', 'game_controller_hovered_background', 'rich_text_setting',
    'draw_notches', 'notch', 'intermediate_mark']),
  skip('skip:picture', CLICKABLE.concat('image_style'), ['draw_shadow_under_picture', 'invert_colors_of_picture_when_disabled',
    'invert_colors_of_picture_when_hovered_or_toggled', 'icon_horizontal_align', 'pie_progress_color', 'strikethrough_color']),
  skip('skip:rich-text', ['label_style', 'textbox_style'], ['rich_text_highlight_error_color', 'rich_text_highlight_warning_color', 'rich_text_highlight_ok_color',
    'selected_rich_text_highlight_error_color', 'selected_rich_text_highlight_warning_color', 'selected_rich_text_highlight_ok_color']),
  skip('skip:tab-badge', ['tab_style'], ['badge_font', 'badge_horizontal_spacing', 'default_badge_font_color', 'selected_badge_font_color',
    'disabled_badge_font_color', 'default_badge_graphical_set', 'selected_badge_graphical_set', 'hover_badge_graphical_set',
    'press_badge_graphical_set', 'disabled_badge_graphical_set']),
  skip('skip:tab-edges', ['tab_style'], ['left_edge_selected_graphical_set', 'right_edge_selected_graphical_set', 'override_graphics_on_edges']),
  skip('skip:progress-caption', ['progressbar_style'], ['embed_text_in_bar', 'side_text_padding', 'other_colors', 'filled_font_color']),
  skip('skip:scrollbars', ['scroll_pane_style'], ['horizontal_scrollbar_style', 'vertical_scrollbar_style', 'scrollbars_go_outside', 'always_draw_borders']),
  skip('skip:table-sort', ['table_style'], ['column_ordering_ascending_button_style', 'column_ordering_descending_button_style',
    'inactive_column_ordering_ascending_button_style', 'inactive_column_ordering_descending_button_style']),
];

/** The adapter for `property` on a style of `type`, if any. */
export function adapterFor(type: string, property: string): Adapter | undefined {
  return ADAPTERS.find((a) => a.types.includes(type) && a.properties.includes(property));
}

/** The rules every widget of a type gets before its properties. */
function baseRules(c: Ctx): void {
  const d = ['box-sizing:border-box', 'position:relative', 'isolation:isolate', 'flex-shrink:0', 'border:0 solid transparent', 'margin:0'];
  const t = c.type;
  if (t === 'label_style') d.push('display:flex', 'flex-direction:column', 'white-space:nowrap');
  else if (t === 'horizontal_flow_style') d.push('display:flex', 'flex-direction:row');
  else if (t === 'table_style') d.push('display:grid', 'grid-template-columns:repeat(var(--fui-columns, 1), auto)', 'align-items:start');
  else if (CLICKABLE.includes(t)) d.push('display:flex', 'flex-direction:row', 'align-items:center', 'justify-content:center', 'cursor:default', 'font:inherit', 'color:inherit', 'background:none');
  else if (t === 'checkbox_style' || t === 'radiobutton_style') d.push('display:inline-flex', 'flex-direction:row', 'align-items:center', 'cursor:pointer', 'user-select:none');
  else if (t === 'textbox_style') d.push('display:inline-flex', 'align-items:center', 'outline:none', 'font:inherit', 'background:none');
  else if (t === 'dropdown_style') d.push('display:inline-flex', 'flex-direction:column', 'position:relative');
  else if (t === 'slider_style') d.push('display:inline-flex', 'flex-direction:row', 'align-items:center', 'position:relative');
  else if (t === 'line_style') d.push('display:block', 'width:100%');
  else if (t === 'scroll_pane_style' || t === 'list_box_style') d.push('display:flex', 'flex-direction:column', 'overflow:auto');
  else if (t === 'image_style' || t === 'empty_widget_style') d.push('display:flex', 'align-items:center', 'justify-content:center');
  else d.push('display:flex', 'flex-direction:column');
  const k = c.kit;
  k.share(c.selector, d);
  k.share(`${c.selector}::before,${c.selector}::after`, ['position:absolute', 'pointer-events:none', 'z-index:-1']);
  if (CONTAINERS.includes(t) && t !== 'table_style') {
    k.share(`${c.selector} > *`, isRow(t) ? ROW_CHILD : COLUMN_CHILD);
    if (t === 'frame_style' || t === 'flow_style' || t === 'scroll_pane_style') {
      k.share(`${c.selector}[data-direction=horizontal]`, ['flex-direction:row']);
      k.share(`${c.selector}[data-direction=horizontal] > *`, ROW_CHILD);
    }
  }
}
const ROW_CHILD = ['--fui-row:1', '--fui-column:0', '--fui-h-cross:auto', '--fui-v-cross:stretch'];
const COLUMN_CHILD = ['--fui-row:0', '--fui-column:1', '--fui-h-cross:stretch', '--fui-v-cross:auto'];

/** Compiles one style (or nested style) into the builder; returns which properties compiled and which missed. */
export function compileStyle(c: Ctx): { compiled: string[]; missed: string[] } {
  const compiled: string[] = [];
  const missed: string[] = [];
  if (!(HANDLED_TYPES as readonly string[]).includes(c.type)) {
    return { compiled, missed: Object.keys(c.props).filter((p) => p !== 'type' && p !== 'parent').sort(compareStrings) };
  }
  baseRules(c);
  const used = new Set<Adapter>();
  for (const p of Object.keys(c.props).sort(compareStrings)) {
    if (p === 'type' || p === 'parent') continue;
    const a = adapterFor(c.type, p);
    if (!a) { missed.push(p); continue; }
    compiled.push(p);
    used.add(a);
  }
  for (const a of ADAPTERS) {
    if (!used.has(a)) continue;
    const parts = a.compile(c);
    if (parts) for (const m of parts) missed.push(m);
  }
  const partMissed = new Set(missed.map((m) => m.split('.')[0]!));
  return { compiled: compiled.filter((p) => !partMissed.has(p)), missed: [...new Set(missed)].sort(compareStrings) };
}

export function compileKit(
  norm: Pick<NormalisedStyles, 'styles' | 'fonts'>,
  tileset: GamePath,
  defaultScale = 0.5,
): Omit<CompiledKit, 'schema' | 'made_from' | 'key'> {
  const kit = new KitBuilder(norm.styles, norm.fonts, tileset, defaultScale);
  const classes: Record<string, CompiledClass> = {};
  for (const name of Object.keys(norm.styles).sort(compareStrings)) {
    const s = norm.styles[name as StyleName]!;
    const r = compileStyle(new Ctx(`.${name}`, s.type, s.properties as Raw, kit));
    const handled = (HANDLED_TYPES as readonly string[]).includes(s.type);
    classes[name] = {
      type: s.type,
      origin: s.origin,
      status: !handled ? 'no-adapter' : r.missed.length ? 'partial' : 'full',
      compiled: r.compiled,
      missed: r.missed,
    };
  }
  const adapters: CompiledKit['adapters'] = {};
  for (const a of ADAPTERS) adapters[a.id] = { properties: [...a.properties].sort(compareStrings), types: [...a.types].sort(compareStrings) };
  return { classes: classes as CompiledKit['classes'], adapters, sprites: kit.sprites, font_faces: kit.faces, css: kit.css() };
}

function pairOf(v: unknown): [number, number] | null {
  if (typeof v === 'number') return [v, v];
  if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') return [v[0], v[1]];
  return null;
}
