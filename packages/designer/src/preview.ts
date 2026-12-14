// Renders a BlueprintDocument into browser HTML + custom style CSS matching kit.css conventions.
import {
  type BlueprintDocument,
  type CustomStyleDef,
  type ElementNode,
  type PackCatalog,
  defaultStyleForElement,
} from './types.js';

export const iconClass = (path: string) => `fui-icon-${path.replace(/[^a-zA-Z0-9_-]+/g, '-')}`;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cssColour(v: unknown): string | null {
  let r: number;
  let g: number;
  let b: number;
  let a = 1;
  if (Array.isArray(v) && v.length >= 3) {
    r = Number(v[0]);
    g = Number(v[1]);
    b = Number(v[2]);
    a = v.length >= 4 ? Number(v[3]) : 1;
  } else if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    r = Number(o.r ?? 0);
    g = Number(o.g ?? 0);
    b = Number(o.b ?? 0);
    a = o.a === undefined ? 1 : Number(o.a);
  } else {
    return null;
  }
  if (![r, g, b, a].every(Number.isFinite)) return null;
  const max = Math.max(r, g, b, a);
  if (max <= 1) {
    r = Math.round(r * 255);
    g = Math.round(g * 255);
    b = Math.round(b * 255);
  } else if (a > 1) {
    a = a / 255;
  }
  const alpha = Math.round(Math.max(0, Math.min(1, a)) * 1000) / 1000;
  return alpha >= 1 ? `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})` : `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)} / ${alpha})`;
}

const ALIGN_MAP: Record<string, string> = { left: 'flex-start', center: 'center', right: 'flex-end', top: 'flex-start', bottom: 'flex-end' };
const TEXT_ALIGN_MAP: Record<string, string> = { left: 'left', center: 'center', right: 'right' };
const px = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? `${v}px` : null);

/** Structural mechanics + fallback styling for Wireframe mode (zero-specificity :where so kit.css wins cleanly). */
const WIDGET_BASE_CSS = `
:where(.fui-preview-root) { display: inline-flex; flex-direction: column; font-family: "fui-default", "Titillium Web", sans-serif; color: #ffe6c0; }
:where(.fui-header) { display: flex; align-items: center; gap: 8px; }
:where(.fui-title) { font-family: "fui-default-bold", "Titillium Web", sans-serif; font-weight: 700; font-size: 18px; color: #ffe6c0; }
:where(.fui-header-filler) { flex: 1 1 auto; height: 14px; background: repeating-linear-gradient(90deg, #1b1b1b 0 4px, #353535 4px 8px); opacity: 0.65; border-radius: 1px; }
.fui-header-filler, .draggable_space, .draggable_space_header { cursor: grab; touch-action: none; user-select: none; }
.fui-dragging, .fui-dragging * { cursor: grabbing !important; user-select: none !important; }
:where(.fui-line-h) { width: 100%; height: 2px; background: #4b4b4b; margin: 4px 0; }
:where(.fui-line-v) { width: 2px; align-self: stretch; background: #4b4b4b; margin: 0 4px; }
:where(.fui-empty) { min-width: 8px; min-height: 8px; flex: 1 1 auto; }
:where(.fui-textfield) { background: #1e1e1e; color: #f2e8d5; border: 1px solid #595959; border-radius: 2px; padding: 3px 6px; font: inherit; font-size: 14px; min-width: 140px; }
:where(.fui-check-row) { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: #ffe6c0; cursor: pointer; user-select: none; }
:where(.fui-check-box) { position: relative; width: 14px; height: 14px; flex-shrink: 0; display: inline-block; }
:where(.fui-dropdown-btn) { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; font: inherit; cursor: pointer; }
:where(.fui-dropdown-value) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-fui-dropdown] { position: relative; }
.fui-preview-root :has([data-fui-dropdown-popup]:not([hidden])) { z-index: 60; }
[data-fui-dropdown] > .fui-dropdown-popup { position: absolute; left: 0; top: 100%; min-width: 100%; max-width: 360px; z-index: 60; overflow-x: hidden; overflow-y: auto; box-shadow: 0 6px 18px rgb(0 0 0 / 0.72); }
[data-fui-dropdown] > .fui-dropdown-popup::before { content: none; }
[data-fui-dropdown] > .fui-dropdown-popup > .fui-dropdown-opt { box-sizing: border-box; width: 100%; max-width: 100%; white-space: nowrap; }
.fui-slider { position: relative; display: inline-flex; align-items: center; min-width: 160px; padding: 4px 0; }
:where(.fui-slider-track) { position: relative; flex: 1 1 auto; height: 8px; display: flex; align-items: center; cursor: pointer; touch-action: none; }
:where(.fui-slider-fill) { position: absolute; left: 0; top: 0; bottom: 0; width: calc(10px + var(--fui-value, 0) * (100% - 20px)); pointer-events: none; }
:where(.fui-slider-thumb) { position: absolute; top: 50%; left: calc(10px + var(--fui-value, 0) * (100% - 20px)); transform: translate(-50%, -50%); pointer-events: auto; cursor: grab; touch-action: none; }
.fui-slider-input { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; margin: 0; }
.fui-sprite-btn { position: relative; }
:where(.fui-icon) { display: block; flex-shrink: 0; width: 32px; height: 32px; background-repeat: no-repeat; background-position: center; background-size: contain; }
:where(.fui-count) { position: absolute; right: 3px; bottom: 2px; line-height: 1; pointer-events: none; color: #fff; font-weight: 700; font-size: 11px; text-shadow: -1px 0 #000, 1px 0 #000, 0 -1px #000, 0 1px #000, 1px 1px 1px #000; }
[data-fui-tab-panel][hidden], [data-fui-dropdown-popup][hidden] { display: none !important; }
`;

/** Translates `<fui-style>` overrides into CSS rules that layer cleanly over parent classes from kit.css. */
export function compileCustomStylesCss(styles: CustomStyleDef[]): string {
  const rules: string[] = [WIDGET_BASE_CSS.trim()];
  for (const s of styles) {
    if (!s.name) continue;
    const p = s.properties;
    const decls: string[] = [];
    const pad = px(p.padding);
    if (pad) decls.push(`padding:${pad}`);
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      const pv = px(p[`${side}_padding`]);
      if (pv) decls.push(`padding-${side}:${pv}`);
      const mv = px(p[`${side}_margin`]);
      if (mv) decls.push(`margin-${side}:${mv}`);
    }
    const mar = px(p.margin);
    if (mar) decls.push(`margin:${mar}`);
    if (Array.isArray(p.size) && p.size.length === 2) {
      decls.push(`width:${px(p.size[0])}`, `height:${px(p.size[1])}`);
    } else if (typeof p.size === 'number') {
      decls.push(`width:${px(p.size)}`, `height:${px(p.size)}`);
    }
    if (px(p.width)) decls.push(`width:${px(p.width)}`);
    if (px(p.height)) decls.push(`height:${px(p.height)}`);
    if (px(p.minimal_width)) decls.push(`min-width:${px(p.minimal_width)}`);
    if (px(p.maximal_width)) decls.push(`max-width:${px(p.maximal_width)}`);
    if (px(p.minimal_height)) decls.push(`min-height:${px(p.minimal_height)}`);
    if (px(p.maximal_height)) decls.push(`max-height:${px(p.maximal_height)}`);
    if (px(p.horizontal_spacing)) decls.push(`column-gap:${px(p.horizontal_spacing)}`);
    if (px(p.vertical_spacing)) decls.push(`row-gap:${px(p.vertical_spacing)}`);

    const hAlign = typeof p.horizontal_align === 'string' ? ALIGN_MAP[p.horizontal_align] : undefined;
    const vAlign = typeof p.vertical_align === 'string' ? ALIGN_MAP[p.vertical_align] : undefined;
    const isRow = s.type === 'horizontal_flow_style' || s.type === 'button_style' || s.type === 'tab_style';
    if (s.type === 'label_style') {
      const textAlign = typeof p.horizontal_align === 'string' ? TEXT_ALIGN_MAP[p.horizontal_align] : undefined;
      if (textAlign) decls.push(`text-align:${textAlign}`);
      if (vAlign) decls.push(`justify-content:${vAlign}`);
    } else if (s.type === 'table_style') {
      if (hAlign) decls.push(`justify-items:${hAlign === 'flex-start' ? 'start' : hAlign === 'flex-end' ? 'end' : 'center'}`);
      if (vAlign) decls.push(`align-items:${vAlign === 'flex-start' ? 'start' : vAlign === 'flex-end' ? 'end' : 'center'}`);
    } else if (isRow) {
      if (hAlign) decls.push(`justify-content:${hAlign}`);
      if (vAlign) decls.push(`align-items:${vAlign}`);
    } else {
      if (hAlign) decls.push(`align-items:${hAlign}`);
      if (vAlign) decls.push(`justify-content:${vAlign}`);
    }

    const hStretch = p.horizontally_stretchable === 'on' || p.horizontally_stretchable === 'stretch_and_expand';
    const vStretch = p.vertically_stretchable === 'on' || p.vertically_stretchable === 'stretch_and_expand';
    if (hStretch && vStretch) decls.push('flex-grow:1', 'align-self:stretch');
    else if (hStretch) decls.push('flex-grow:var(--fui-row,0)', 'align-self:var(--fui-h-cross,auto)');
    else if (vStretch) decls.push('flex-grow:var(--fui-column,0)', 'align-self:var(--fui-v-cross,auto)');

    const fc = cssColour(p.font_color ?? p.default_font_color);
    if (fc) decls.push(`color:${fc}`);
    if (p.single_line === true) decls.push('white-space:nowrap');
    else if (p.single_line === false) decls.push('white-space:normal');
    if (decls.length) {
      const safeCls = s.name.replace(/[^a-zA-Z0-9_-]/g, '_');
      rules.push(`.${safeCls}{${decls.join(';')}}`);
      if (!isRow && s.type !== 'label_style' && s.type !== 'table_style' && s.type !== 'vertical_flow_style' && (hAlign || vAlign)) {
        const rowDecls: string[] = [];
        if (hAlign) rowDecls.push(`justify-content:${hAlign}`);
        if (vAlign) rowDecls.push(`align-items:${vAlign}`);
        rules.push(`.${safeCls}[data-direction=horizontal]{${rowDecls.join(';')}}`);
      }
    }
  }
  return rules.join('\n');
}

const RICH_TEXT_NAMED_COLORS: Record<string, string> = {
  red: '#ff6666',
  green: '#6be66b',
  blue: '#66aaff',
  yellow: '#ffe666',
  orange: '#ff9f33',
  cyan: '#66e0e0',
  pink: '#ff88cc',
  purple: '#c288ff',
  white: '#ffffff',
  black: '#111111',
  gray: '#9e9e9e',
  grey: '#9e9e9e',
  default: '#ffe6c0',
};

const RICH_TEXT_ICON_TAG = /^\[(img|item|fluid|entity|recipe|virtual-signal|technology|tile|space-location|quality)=([^\]]+)\]/i;
const RICH_TEXT_COLOR_OPEN = /^\[color=([^\]]+)\]/i;
const RICH_TEXT_FONT_OPEN = /^\[font=([^\]]+)\]/i;

function resolveRichTextSprite(kind: string, rawVal: string): string | null {
  const val = rawVal.trim().split(',')[0]?.trim() ?? '';
  if (!val) return null;
  const k = kind.toLowerCase();
  if (k === 'img') {
    if (val.includes('/')) return val;
    if (val.includes('.')) {
      const idx = val.indexOf('.');
      return `${val.slice(0, idx)}/${val.slice(idx + 1)}`;
    }
    return `utility/${val}`;
  }
  return `${k}/${val}`;
}

function resolveRichTextColor(raw: string): string | null {
  const trimmed = raw.trim().toLowerCase();
  if (RICH_TEXT_NAMED_COLORS[trimmed]) return RICH_TEXT_NAMED_COLORS[trimmed]!;
  if (/^#[0-9a-f]{3,8}$/.test(trimmed)) return trimmed;
  const parts = trimmed.split(',').map((s) => Number(s.trim()));
  if (parts.length >= 3 && parts.every((n) => Number.isFinite(n))) {
    const scale = parts.slice(0, 3).every((n) => n >= 0 && n <= 1) ? 255 : 1;
    const r = Math.max(0, Math.min(255, Math.round(parts[0]! * scale)));
    const g = Math.max(0, Math.min(255, Math.round(parts[1]! * scale)));
    const b = Math.max(0, Math.min(255, Math.round(parts[2]! * scale)));
    return `rgb(${r}, ${g}, ${b})`;
  }
  return null;
}

function extractRichTextSprites(text: string | undefined, out: Set<string>) {
  if (!text || !text.includes('[')) return;
  const re = /\[(img|item|fluid|entity|recipe|virtual-signal|technology|tile|space-location|quality)=([^\]]+)\]/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const sprite = resolveRichTextSprite(m[1]!, m[2]!);
    if (sprite) out.add(sprite);
  }
}

/** Renders Factorio rich-text captions ([img=...], [item=...], [color=...], [font=...]) safely to HTML. */
export function renderRichText(text: string): string {
  if (!text.includes('[')) return escapeHtml(text);
  let out = '';
  let i = 0;
  const openStack: ('color' | 'font')[] = [];

  while (i < text.length) {
    if (text[i] === '[') {
      const rest = text.slice(i);

      if (/^\[\/color\]/i.test(rest)) {
        const idx = openStack.lastIndexOf('color');
        if (idx >= 0) {
          openStack.splice(idx, 1);
          out += '</span>';
        }
        i += 8;
        continue;
      }
      if (/^\[\/font\]/i.test(rest)) {
        const idx = openStack.lastIndexOf('font');
        if (idx >= 0) {
          openStack.splice(idx, 1);
          out += '</span>';
        }
        i += 7;
        continue;
      }

      const iconMatch = RICH_TEXT_ICON_TAG.exec(rest);
      if (iconMatch) {
        const sprite = resolveRichTextSprite(iconMatch[1]!, iconMatch[2]!);
        if (sprite) {
          out += `<span class="fui-rt-icon fui-icon ${escapeHtml(iconClass(sprite))}" data-fui-sprite="${escapeHtml(sprite)}"></span>`;
        }
        i += iconMatch[0].length;
        continue;
      }

      const colorMatch = RICH_TEXT_COLOR_OPEN.exec(rest);
      if (colorMatch) {
        const cssColor = resolveRichTextColor(colorMatch[1]!);
        if (cssColor) {
          openStack.push('color');
          out += `<span class="fui-rt-color" style="color:${escapeHtml(cssColor)}">`;
          i += colorMatch[0].length;
          continue;
        }
      }

      const fontMatch = RICH_TEXT_FONT_OPEN.exec(rest);
      if (fontMatch) {
        const fontName = fontMatch[1]!.trim();
        openStack.push('font');
        out += `<span class="fui-rt-font" data-fui-font="${escapeHtml(fontName)}">`;
        i += fontMatch[0].length;
        continue;
      }
    }

    const nextBracket = text.indexOf('[', i + 1);
    const chunkEnd = nextBracket === -1 ? text.length : nextBracket;
    out += escapeHtml(text.slice(i, chunkEnd));
    i = chunkEnd;
  }

  while (openStack.length) {
    openStack.pop();
    out += '</span>';
  }
  // Wrap in a single inline span so flex-column parents in kit.css (.label, .fui-title) never stack rich-text runs vertically.
  return `<span class="fui-rt-line">${out}</span>`;
}

function chooseElemSpritePath(node: ElementNode): string | undefined {
  if (node.sprite) return node.sprite;
  if (!node.elemValue) return undefined;
  if (node.elemValue.includes('/')) return node.elemValue;
  const cat = node.elemType === 'signal' ? 'virtual-signal' : (node.elemType ?? 'item');
  return `${cat}/${node.elemValue}`;
}

/** Collects sorted unique sprite paths referenced in a BlueprintDocument (including rich-text icons). */
export function collectSprites(doc: BlueprintDocument): string[] {
  const found = new Set<string>();
  const walk = (n: ElementNode) => {
    if (n.sprite) found.add(n.sprite);
    if (n.hoveredSprite) found.add(n.hoveredSprite);
    if (n.clickedSprite) found.add(n.clickedSprite);
    if (n.type === 'choose-elem-button') {
      const sp = chooseElemSpritePath(n);
      if (sp) found.add(sp);
    }
    extractRichTextSprites(n.caption, found);
    extractRichTextSprites(n.leftLabelCaption, found);
    extractRichTextSprites(n.rightLabelCaption, found);
    if (n.items) {
      for (const it of n.items) extractRichTextSprites(it, found);
    }
    for (const c of n.children) walk(c);
  };
  for (const r of doc.roots) walk(r);
  return [...found].sort();
}

function classListFor(node: ElementNode, customMap: Map<string, CustomStyleDef>, extra: string[] = []): string {
  const classes: string[] = [];
  const chosen = node.style ?? defaultStyleForElement(node);
  // Walk custom style parents so a custom style inherits kit.css sprite rules from its Factorio parent chain.
  const seen = new Set<string>();
  let cur: string | undefined = chosen;
  const chain: string[] = [];
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    chain.push(cur);
    cur = customMap.get(cur)?.parent;
  }
  for (const cls of chain.reverse()) classes.push(customMap.has(cls) ? cls.replace(/[^a-zA-Z0-9_-]/g, '_') : cls);
  classes.push(...extra);
  if (node.previewState) classes.push(node.previewState);
  if (node.enabled === false) classes.push('disabled');
  return classes.map(escapeHtml).join(' ');
}

function renderSpriteSpan(sprite: string | undefined): string {
  if (!sprite) return '<span class="fui-icon"></span>';
  const cls = iconClass(sprite);
  return `<span class="fui-icon ${escapeHtml(cls)}" data-fui-sprite="${escapeHtml(sprite)}"></span>`;
}

function isDraggableStyle(style: string | undefined, customMap: Map<string, CustomStyleDef>): boolean {
  let cur = style;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    if (cur === 'draggable_space' || cur === 'draggable_space_header') return true;
    seen.add(cur);
    cur = customMap.get(cur)?.parent;
  }
  return false;
}

export interface RenderPreviewOptions {
  /** Emit data-fui-path (and data-fui-name when named) so interactive runtimes can map DOM events to ElementNodes. */
  emitPaths?: boolean;
}

/** Renders the blueprint into semantic HTML and custom CSS compatible with kit.css. */
export function renderPreviewHtml(
  doc: BlueprintDocument,
  _catalog?: PackCatalog,
  options?: RenderPreviewOptions,
): { html: string; customCss: string } {
  const customMap = new Map<string, CustomStyleDef>();
  for (const s of doc.styles) if (s.name) customMap.set(s.name, s);
  const emitPaths = Boolean(options?.emitPaths);

  const renderNode = (node: ElementNode, nodePath: string): string => {
    const hiddenAttr = node.visible === false ? ' style="display:none"' : '';
    const titleAttr = node.tooltip ? ` title="${escapeHtml(node.tooltip)}"` : '';
    const dirAttr = node.direction ? ` data-direction="${node.direction}"` : '';
    const lineAttr = node.line > 0 ? ` data-fui-line="${node.line}" data-fui-type="${node.type}"` : '';
    const pathAttr = emitPaths
      ? ` data-fui-path="${nodePath}"${node.name ? ` data-fui-name="${escapeHtml(node.name)}"` : ''}${lineAttr}`
      : lineAttr;
    const renderChildren = (children: ElementNode[], basePath: string) =>
      children.map((c, idx) => renderNode(c, `${basePath}.${idx}`)).join('');

    switch (node.type) {
      case 'frame': {
        const header = node.caption !== undefined
          ? `<div class="fui-header"><span class="fui-title">${renderRichText(node.caption)}</span><span class="fui-header-filler" data-fui-drag-handle></span></div>`
          : '';
        return `<div class="${classListFor(node, customMap)}" data-fui-frame${dirAttr}${titleAttr}${hiddenAttr}${pathAttr}>${header}${renderChildren(node.children, nodePath)}</div>`;
      }
      case 'flow':
        return `<div class="${classListFor(node, customMap)}" data-direction="${node.direction ?? 'horizontal'}"${titleAttr}${hiddenAttr}${pathAttr}>${renderChildren(node.children, nodePath)}</div>`;
      case 'scroll-pane':
        return `<div class="${classListFor(node, customMap)}"${dirAttr}${titleAttr}${hiddenAttr}${pathAttr}>${renderChildren(node.children, nodePath)}</div>`;
      case 'table': {
        const cols = Math.max(1, Math.round(node.columnCount ?? 1));
        return `<div class="${classListFor(node, customMap)}" style="--fui-columns:${cols}${node.visible === false ? ';display:none' : ''}"${titleAttr}${pathAttr}>${renderChildren(node.children, nodePath)}</div>`;
      }
      case 'tabbed-pane': {
        const tabEntries = node.children
          .map((child, childIdx) => ({ child, childIdx }))
          .filter((entry) => entry.child.type === 'tab');
        const activeIdx = Math.max(0, Math.min(tabEntries.length - 1, (node.selectedIndex ?? 1) - 1));
        const tabButtons = tabEntries.map(({ child: t, childIdx }, idx) => {
          const sel = idx === activeIdx ? ['selected'] : [];
          const tabLineAttr = t.line > 0 ? ` data-fui-line="${t.line}" data-fui-type="tab"` : '';
          const tabPathAttr = emitPaths
            ? ` data-fui-path="${nodePath}.${childIdx}"${t.name ? ` data-fui-name="${escapeHtml(t.name)}"` : ''}${tabLineAttr}`
            : tabLineAttr;
          return `<button type="button" class="${classListFor(t, customMap, sel)}" data-fui-tab-btn="${idx}"${tabPathAttr}>${renderRichText(t.caption ?? `Tab ${idx + 1}`)}</button>`;
        }).join('');
        const panels = tabEntries.map(({ child: t, childIdx }, idx) => {
          const hid = idx === activeIdx ? '' : ' hidden';
          return `<div data-fui-tab-panel="${idx}"${hid}>${renderChildren(t.children, `${nodePath}.${childIdx}`)}</div>`;
        }).join('');
        return `<div class="${classListFor(node, customMap)}" data-fui-tabbed-pane${titleAttr}${hiddenAttr}${pathAttr}><div class="fui-tabs" style="--fui-columns:${Math.max(1, tabEntries.length)}">${tabButtons}</div><div class="fui-tab-content">${panels}</div></div>`;
      }
      case 'tab':
        return `<div data-fui-tab-orphan${pathAttr}>${renderChildren(node.children, nodePath)}</div>`;
      case 'label':
        return `<span class="${classListFor(node, customMap)}"${titleAttr}${hiddenAttr}${pathAttr}>${renderRichText(node.caption ?? '')}</span>`;
      case 'button': {
        const dis = node.enabled === false ? ' disabled' : '';
        return `<button type="button" class="${classListFor(node, customMap)}"${dis}${titleAttr}${hiddenAttr}${pathAttr}><span>${renderRichText(node.caption ?? '')}</span></button>`;
      }
      case 'sprite-button': {
        const dis = node.enabled === false ? ' disabled' : '';
        const count = node.number !== undefined ? `<span class="fui-count">${escapeHtml(String(node.number))}</span>` : '';
        return `<button type="button" class="${classListFor(node, customMap, ['fui-sprite-btn'])}"${dis}${titleAttr}${hiddenAttr}${pathAttr}>${renderSpriteSpan(node.sprite)}${count}</button>`;
      }
      case 'choose-elem-button': {
        const dis = node.enabled === false ? ' disabled' : '';
        const spritePath = chooseElemSpritePath(node);
        const elemType = node.elemType ?? 'item';
        const inner = spritePath
          ? renderSpriteSpan(spritePath)
          : `<span class="fui-choose-elem-placeholder" title="choose ${escapeHtml(elemType)}">+</span>`;
        return `<button type="button" class="${classListFor(node, customMap, ['fui-sprite-btn', 'fui-choose-elem-btn'])}" data-fui-elem-type="${escapeHtml(elemType)}"${dis}${titleAttr}${hiddenAttr}${pathAttr}>${inner}</button>`;
      }
      case 'sprite':
        return `<div class="${classListFor(node, customMap)}"${titleAttr}${hiddenAttr}${pathAttr}>${renderSpriteSpan(node.sprite)}</div>`;
      case 'progressbar': {
        const val = Math.max(0, Math.min(1, node.value ?? 0));
        return `<div class="${classListFor(node, customMap)}" style="--fui-value:${val}${node.visible === false ? ';display:none' : ''}"${titleAttr}${pathAttr}></div>`;
      }
      case 'textfield':
        return `<input type="text" class="${classListFor(node, customMap, ['fui-textfield'])}" value="${escapeHtml(node.text ?? '')}"${node.enabled === false ? ' disabled' : ''}${titleAttr}${hiddenAttr}${pathAttr}>`;
      case 'checkbox':
      case 'radiobutton': {
        const checked = Boolean(node.state);
        const role = node.type === 'radiobutton' ? 'radio' : 'checkbox';
        const extra = checked ? ['fui-check-row', 'selected'] : ['fui-check-row'];
        return `<div role="${role}" tabindex="${node.enabled === false ? '-1' : '0'}" aria-checked="${checked ? 'true' : 'false'}" class="${classListFor(node, customMap, extra)}" data-fui-check="${node.type}"${titleAttr}${hiddenAttr}${pathAttr}><span class="fui-check-box"></span><span class="fui-check-label">${renderRichText(node.caption ?? '')}</span></div>`;
      }
      case 'switch': {
        const swState = node.switchState ?? 'left';
        const allowNone = Boolean(node.allowNoneState);
        const leftLbl = node.leftLabelCaption !== undefined
          ? `<span class="fui-switch-label${swState === 'left' ? ' active' : ''}"${node.leftLabelTooltip ? ` title="${escapeHtml(node.leftLabelTooltip)}"` : ''}>${renderRichText(node.leftLabelCaption)}</span>`
          : '';
        const rightLbl = node.rightLabelCaption !== undefined
          ? `<span class="fui-switch-label${swState === 'right' ? ' active' : ''}"${node.rightLabelTooltip ? ` title="${escapeHtml(node.rightLabelTooltip)}"` : ''}>${renderRichText(node.rightLabelCaption)}</span>`
          : '';
        const dis = node.enabled === false ? ' aria-disabled="true"' : '';
        return `<div role="switch" tabindex="${node.enabled === false ? '-1' : '0'}" class="${classListFor(node, customMap, ['fui-switch'])}" data-fui-switch data-switch-state="${swState}" data-allow-none="${allowNone ? 'true' : 'false'}"${dis}${titleAttr}${hiddenAttr}${pathAttr}>${leftLbl}<span class="fui-switch-track"><span class="fui-switch-thumb"></span></span>${rightLbl}</div>`;
      }
      case 'drop-down': {
        const items = node.items ?? [];
        const selIdx = Math.max(0, Math.min(items.length - 1, (node.selectedIndex ?? 1) - 1));
        const selectedLabel = items[selIdx] ?? '';
        const opts = items.map((it, i) => `<button type="button" class="fui-dropdown-opt${i === selIdx ? ' selected' : ''}" data-fui-dropdown-opt="${i}">${renderRichText(it)}</button>`).join('');
        const dis = node.enabled === false ? ' disabled' : '';
        return `<div class="${classListFor(node, customMap)}" data-fui-dropdown${titleAttr}${hiddenAttr}${pathAttr}><button type="button" class="fui-dropdown-btn" data-fui-dropdown-toggle aria-expanded="false"${dis}><span class="fui-dropdown-value">${renderRichText(selectedLabel)}</span><span class="fui-dropdown-arrow"></span></button><div class="fui-dropdown-popup" data-fui-dropdown-popup hidden>${opts}</div></div>`;
      }
      case 'list-box': {
        const items = node.items ?? [];
        const selIdx = node.selectedIndex !== undefined ? Math.max(0, Math.min(items.length - 1, node.selectedIndex - 1)) : -1;
        const rows = items.map((it, i) => `<button type="button" class="fui-listbox-item${i === selIdx ? ' selected' : ''}" data-fui-listbox-item="${i}">${renderRichText(it)}</button>`).join('');
        return `<div role="listbox" class="${classListFor(node, customMap, ['fui-listbox'])}" data-fui-listbox${titleAttr}${hiddenAttr}${pathAttr}>${rows}</div>`;
      }
      case 'slider': {
        const min = Number.isFinite(node.minimumValue) ? node.minimumValue! : 0;
        const max = Number.isFinite(node.maximumValue) ? node.maximumValue! : 100;
        const val = Number.isFinite(node.value) ? node.value! : min;
        const norm = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0;
        const stepAttr = Number.isFinite(node.valueStep) ? ` data-step="${node.valueStep}"` : '';
        return `<div class="${classListFor(node, customMap, ['fui-slider'])}" data-fui-slider data-min="${min}" data-max="${max}"${stepAttr} style="--fui-value:${norm}${node.visible === false ? ';display:none' : ''}"${titleAttr}${pathAttr}><div class="fui-slider-track" data-fui-slider-track><div class="fui-slider-fill"></div><div class="fui-slider-thumb" data-fui-slider-thumb></div></div><input type="range" class="fui-slider-input" min="${min}" max="${max}" value="${val}" aria-label="${escapeHtml(node.caption ?? node.name ?? 'Slider')}"${node.enabled === false ? ' disabled' : ''}></div>`;
      }
      case 'line': {
        const dirClass = node.direction === 'vertical' ? 'fui-line-v' : 'fui-line-h';
        return `<div class="${classListFor(node, customMap, [dirClass])}"${titleAttr}${hiddenAttr}${pathAttr}></div>`;
      }
      case 'empty-widget': {
        const dragAttr = isDraggableStyle(node.style, customMap) ? ' data-fui-drag-handle' : '';
        return `<div class="${classListFor(node, customMap, ['fui-empty'])}"${dragAttr}${titleAttr}${hiddenAttr}${pathAttr}></div>`;
      }
    }
  };

  return {
    html: `<div class="fui-preview-root">${doc.roots.map((r, idx) => renderNode(r, String(idx))).join('')}</div>`,
    customCss: compileCustomStylesCss(doc.styles),
  };
}
