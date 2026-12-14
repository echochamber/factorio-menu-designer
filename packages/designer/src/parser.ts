// Zero-dependency HTML-subset parser for .fui.html prototypes (<fui-*> custom elements and <fui-style>).
import {
  type BlueprintDocument,
  type CustomStyleDef,
  type Diagnostic,
  ELEM_TYPES,
  type ElemType,
  ELEMENT_TYPES,
  type ElementNode,
  type ElementType,
  TEXT_CAPTION_TYPES,
} from './types.js';

const ELEMENT_SET = new Set<string>(ELEMENT_TYPES);
const ELEM_TYPE_SET = new Set<string>(ELEM_TYPES);

function computeLineStarts(src: string): number[] {
  const starts = [0];
  for (let i = 0; i < src.length; i++) {
    if (src.charCodeAt(i) === 10) starts.push(i + 1);
  }
  return starts;
}

function lineAt(starts: number[], offset: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid]! <= offset) lo = mid + 1;
    else hi = mid - 1;
  }
  return lo;
}

function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|apos|#39|#x27);/g, (m, k: string) => {
    switch (k) {
      case 'amp': return '&';
      case 'lt': return '<';
      case 'gt': return '>';
      case 'quot': return '"';
      case 'apos':
      case '#39':
      case '#x27': return "'";
      default: return m;
    }
  });
}

interface RawAttr {
  name: string;
  value: string | true;
  line: number;
}

function parseAttributes(raw: string, startOffset: number, lineStarts: number[], diagnostics: Diagnostic[]): RawAttr[] {
  const attrs: RawAttr[] = [];
  let i = 0;
  const n = raw.length;
  while (i < n) {
    while (i < n && /\s/.test(raw[i]!)) i++;
    if (i >= n) break;
    const nameStart = i;
    while (i < n && /[a-zA-Z0-9_:-]/.test(raw[i]!)) i++;
    if (i === nameStart) {
      diagnostics.push({ severity: 'error', message: `Unexpected character "${raw[i]}" in attribute list`, line: lineAt(lineStarts, startOffset + i) });
      i++;
      continue;
    }
    const name = raw.slice(nameStart, i);
    const attrLine = lineAt(lineStarts, startOffset + nameStart);
    while (i < n && /\s/.test(raw[i]!)) i++;
    if (raw[i] !== '=') {
      attrs.push({ name, value: true, line: attrLine });
      continue;
    }
    i++; // '='
    while (i < n && /\s/.test(raw[i]!)) i++;
    if (i >= n) {
      diagnostics.push({ severity: 'error', message: `Attribute "${name}" is missing a value`, line: attrLine });
      break;
    }
    const q = raw[i];
    if (q === '"' || q === "'") {
      i++;
      const valStart = i;
      while (i < n && raw[i] !== q) i++;
      if (i >= n) {
        diagnostics.push({ severity: 'error', message: `Unterminated string for attribute "${name}"`, line: attrLine });
      }
      attrs.push({ name, value: decodeEntities(raw.slice(valStart, i)), line: attrLine });
      i++;
    } else {
      const valStart = i;
      while (i < n && !/\s/.test(raw[i]!)) i++;
      attrs.push({ name, value: decodeEntities(raw.slice(valStart, i)), line: attrLine });
    }
  }
  return attrs;
}

function parseBool(v: string | true, name: string, line: number, diagnostics: Diagnostic[]): boolean | undefined {
  if (v === true) return true;
  if (v === 'true') return true;
  if (v === 'false') return false;
  diagnostics.push({ severity: 'error', message: `Attribute "${name}" expected true or false, got "${v}"`, line });
  return undefined;
}

function parseNum(v: string | true, name: string, line: number, diagnostics: Diagnostic[]): number | undefined {
  if (v === true) {
    diagnostics.push({ severity: 'error', message: `Attribute "${name}" requires a numeric value`, line });
    return undefined;
  }
  const num = Number(v);
  if (!Number.isFinite(num) || v.trim() === '') {
    diagnostics.push({ severity: 'error', message: `Attribute "${name}" expected a number, got "${v}"`, line });
    return undefined;
  }
  return num;
}

function parseStr(v: string | true, name: string, line: number, diagnostics: Diagnostic[]): string | undefined {
  if (v === true) {
    diagnostics.push({ severity: 'error', message: `Attribute "${name}" requires a string value`, line });
    return undefined;
  }
  return v;
}

function parseJsonValue(v: string | true, name: string, line: number, diagnostics: Diagnostic[]): unknown {
  if (v === true) {
    diagnostics.push({ severity: 'error', message: `Attribute "${name}" requires a JSON value`, line });
    return undefined;
  }
  try {
    return JSON.parse(v);
  } catch (e) {
    diagnostics.push({ severity: 'error', message: `Invalid JSON in "${name}": ${(e as Error).message}`, line });
    return undefined;
  }
}

function parseItemsAttr(v: string | true, line: number, diagnostics: Diagnostic[]): string[] | undefined {
  if (v === true) {
    diagnostics.push({ severity: 'error', message: 'Attribute "items" requires a list of items', line });
    return undefined;
  }
  const trimmed = v.trim();
  if (trimmed.startsWith('[')) {
    const parsed = parseJsonValue(trimmed, 'items', line, diagnostics);
    if (Array.isArray(parsed)) return parsed.map(String);
    diagnostics.push({ severity: 'error', message: 'Attribute "items" JSON value must be an array', line });
    return undefined;
  }
  if (!trimmed) return [];
  const sep = trimmed.includes('|') ? '|' : ',';
  return trimmed.split(sep).map((s) => s.trim()).filter(Boolean);
}

function parseStyleValue(v: string | true, prop: string, line: number, diagnostics: Diagnostic[]): unknown {
  if (v === true) return true;
  const t = v.trim();
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^-?\d+(?:\.\d+)?$/.test(t)) return Number(t);
  if (/^-?\d+(?:\.\d+)?(?:\s*,\s*-?\d+(?:\.\d+)?)+$/.test(t)) {
    return t.split(',').map((part) => Number(part.trim()));
  }
  if (t.startsWith('[') || t.startsWith('{')) {
    return parseJsonValue(t, prop, line, diagnostics);
  }
  return v;
}

function buildStyleDef(attrs: RawAttr[], line: number, diagnostics: Diagnostic[]): CustomStyleDef | null {
  let name = '';
  let type = '';
  let parent: string | undefined;
  const properties: Record<string, unknown> = {};
  for (const attr of attrs) {
    const key = attr.name.replace(/-/g, '_');
    if (key === 'name') name = parseStr(attr.value, attr.name, attr.line, diagnostics) ?? '';
    else if (key === 'type') type = parseStr(attr.value, attr.name, attr.line, diagnostics) ?? '';
    else if (key === 'parent') parent = parseStr(attr.value, attr.name, attr.line, diagnostics);
    else properties[key] = parseStyleValue(attr.value, key, attr.line, diagnostics);
  }
  if (!name) diagnostics.push({ severity: 'error', message: '<fui-style> is missing a "name" attribute', line });
  if (!type) diagnostics.push({ severity: 'error', message: `<fui-style${name ? ` "${name}"` : ''}> is missing a "type" attribute`, line });
  return { name, type, ...(parent ? { parent } : {}), properties, line };
}

function buildElementNode(type: ElementType, attrs: RawAttr[], line: number, diagnostics: Diagnostic[]): ElementNode {
  const node: ElementNode = { type, children: [], line };
  for (const attr of attrs) {
    const key = attr.name.replace(/_/g, '-');
    switch (key) {
      case 'name': node.name = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'style': node.style = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'direction': {
        const dir = parseStr(attr.value, attr.name, attr.line, diagnostics);
        if (dir === 'horizontal' || dir === 'vertical') node.direction = dir;
        else if (dir !== undefined) {
          diagnostics.push({ severity: 'error', message: `Invalid direction "${dir}" (expected horizontal or vertical)`, line: attr.line });
        }
        break;
      }
      case 'caption': node.caption = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'tooltip': node.tooltip = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'sprite': node.sprite = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'hovered-sprite': node.hoveredSprite = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'clicked-sprite': node.clickedSprite = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'number': node.number = parseNum(attr.value, attr.name, attr.line, diagnostics); break;
      case 'column-count': node.columnCount = parseNum(attr.value, attr.name, attr.line, diagnostics); break;
      case 'value': node.value = parseNum(attr.value, attr.name, attr.line, diagnostics); break;
      case 'text': node.text = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'state': node.state = parseBool(attr.value, attr.name, attr.line, diagnostics); break;
      case 'items': node.items = parseItemsAttr(attr.value, attr.line, diagnostics); break;
      case 'selected-index': node.selectedIndex = parseNum(attr.value, attr.name, attr.line, diagnostics); break;
      case 'minimum-value': node.minimumValue = parseNum(attr.value, attr.name, attr.line, diagnostics); break;
      case 'maximum-value': node.maximumValue = parseNum(attr.value, attr.name, attr.line, diagnostics); break;
      case 'value-step': node.valueStep = parseNum(attr.value, attr.name, attr.line, diagnostics); break;
      case 'elem-type': {
        const et = parseStr(attr.value, attr.name, attr.line, diagnostics);
        if (et && ELEM_TYPE_SET.has(et)) node.elemType = et as ElemType;
        else if (et !== undefined) {
          diagnostics.push({ severity: 'error', message: `Invalid elem-type "${et}"`, line: attr.line });
        }
        break;
      }
      case 'elem-value': node.elemValue = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'switch-state': {
        const sw = parseStr(attr.value, attr.name, attr.line, diagnostics);
        if (sw === 'left' || sw === 'none' || sw === 'right') node.switchState = sw;
        else if (sw !== undefined) {
          diagnostics.push({ severity: 'error', message: `Invalid switch-state "${sw}" (expected left, none, or right)`, line: attr.line });
        }
        break;
      }
      case 'allow-none-state': node.allowNoneState = parseBool(attr.value, attr.name, attr.line, diagnostics); break;
      case 'left-label-caption': node.leftLabelCaption = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'right-label-caption': node.rightLabelCaption = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'left-label-tooltip': node.leftLabelTooltip = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'right-label-tooltip': node.rightLabelTooltip = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'enabled': node.enabled = parseBool(attr.value, attr.name, attr.line, diagnostics); break;
      case 'visible': node.visible = parseBool(attr.value, attr.name, attr.line, diagnostics); break;
      case 'ignored-by-interaction': node.ignoredByInteraction = parseBool(attr.value, attr.name, attr.line, diagnostics); break;
      case 'preview-state': node.previewState = parseStr(attr.value, attr.name, attr.line, diagnostics); break;
      case 'tags': {
        const parsed = parseJsonValue(attr.value, attr.name, attr.line, diagnostics);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          node.tags = parsed as Record<string, unknown>;
        } else if (parsed !== undefined) {
          diagnostics.push({ severity: 'error', message: 'Attribute "tags" must be a JSON object', line: attr.line });
        }
        break;
      }
      default:
        diagnostics.push({ severity: 'warning', message: `Unknown attribute "${attr.name}" on <fui-${type}>`, line: attr.line });
    }
  }
  return node;
}

/** Parses `.fui.html` source into custom style definitions, an element tree, and diagnostics. */
export function parseBlueprint(source: string): BlueprintDocument {
  const lineStarts = computeLineStarts(source);
  const styles: CustomStyleDef[] = [];
  const roots: ElementNode[] = [];
  const diagnostics: Diagnostic[] = [];

  type StackEntry = { kind: 'element'; node: ElementNode; textParts: string[] } | { kind: 'style'; line: number };
  const stack: StackEntry[] = [];

  const attach = (node: ElementNode) => {
    const parent = stack.at(-1);
    if (parent?.kind === 'element') parent.node.children.push(node);
    else if (!parent) roots.push(node);
    else diagnostics.push({ severity: 'error', message: `<fui-${node.type}> cannot be nested inside <fui-style>`, line: node.line });
  };

  let i = 0;
  const n = source.length;
  while (i < n) {
    const lt = source.indexOf('<', i);
    const textChunk = lt === -1 ? source.slice(i) : source.slice(i, lt);
    if (textChunk) {
      const top = stack.at(-1);
      const trimmed = textChunk.trim();
      if (top?.kind === 'element') {
        if (TEXT_CAPTION_TYPES.has(top.node.type)) top.textParts.push(textChunk);
        else if (trimmed) {
          diagnostics.push({ severity: 'warning', message: `Text inside <fui-${top.node.type}> is ignored; use <fui-label>`, line: lineAt(lineStarts, i) });
        }
      } else if (trimmed) {
        diagnostics.push({ severity: 'warning', message: `Top-level text "${trimmed.slice(0, 30)}" is outside any <fui-*> element`, line: lineAt(lineStarts, i) });
      }
    }
    if (lt === -1) break;

    const tagLine = lineAt(lineStarts, lt);
    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      if (end === -1) {
        diagnostics.push({ severity: 'error', message: 'Unterminated HTML comment', line: tagLine });
        break;
      }
      i = end + 3;
      continue;
    }

    // Find closing '>' outside quoted attributes.
    let p = lt + 1;
    let quote: string | null = null;
    while (p < n) {
      const ch = source[p]!;
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      p++;
    }
    if (p >= n) {
      diagnostics.push({ severity: 'error', message: 'Unterminated tag "<"', line: tagLine });
      break;
    }

    const inner = source.slice(lt + 1, p);
    i = p + 1;

    if (inner.startsWith('/')) {
      const closeName = inner.slice(1).trim().toLowerCase();
      if (closeName === 'fui-style') {
        const top = stack.at(-1);
        if (top?.kind === 'style') stack.pop();
        else diagnostics.push({ severity: 'error', message: 'Unexpected closing </fui-style>', line: tagLine });
        continue;
      }
      if (!closeName.startsWith('fui-') || !ELEMENT_SET.has(closeName.slice(4))) {
        diagnostics.push({ severity: 'error', message: `Unknown closing tag </${closeName}>`, line: tagLine });
        continue;
      }
      const expectedType = closeName.slice(4) as ElementType;
      const top = stack.at(-1);
      if (!top || top.kind !== 'element' || top.node.type !== expectedType) {
        const actual = top?.kind === 'element' ? `<fui-${top.node.type}>` : top?.kind === 'style' ? '<fui-style>' : 'end of file';
        diagnostics.push({ severity: 'error', message: `Mismatched closing </fui-${expectedType}> (expected close for ${actual})`, line: tagLine });
        continue;
      }
      stack.pop();
      if (top.node.caption === undefined && TEXT_CAPTION_TYPES.has(top.node.type)) {
        const combined = decodeEntities(top.textParts.join('')).trim();
        if (combined) top.node.caption = combined;
      }
      attach(top.node);
      continue;
    }

    const selfClosing = inner.trimEnd().endsWith('/');
    const body = selfClosing ? inner.trimEnd().slice(0, -1) : inner;
    const match = /^\s*([a-zA-Z0-9_-]+)([\s\S]*)$/.exec(body);
    if (!match) {
      diagnostics.push({ severity: 'error', message: 'Empty tag "<>"', line: tagLine });
      continue;
    }
    const rawTag = match[1]!.toLowerCase();
    const attrStr = match[2] ?? '';
    const attrOffset = lt + 1 + (match[0]!.length - attrStr.length);
    const attrs = parseAttributes(attrStr, attrOffset, lineStarts, diagnostics);

    if (rawTag === 'fui-style') {
      if (stack.length > 0) {
        diagnostics.push({ severity: 'error', message: '<fui-style> must be declared at the top level', line: tagLine });
      }
      const def = buildStyleDef(attrs, tagLine, diagnostics);
      if (def) styles.push(def);
      if (!selfClosing) stack.push({ kind: 'style', line: tagLine });
      continue;
    }

    if (!rawTag.startsWith('fui-') || !ELEMENT_SET.has(rawTag.slice(4))) {
      diagnostics.push({
        severity: 'error',
        message: `Unsupported tag <${rawTag}>: only Factorio <fui-*> elements and <fui-style> are allowed`,
        line: tagLine,
      });
      continue;
    }

    const elType = rawTag.slice(4) as ElementType;
    const node = buildElementNode(elType, attrs, tagLine, diagnostics);
    if (elType === 'tab') {
      const parent = stack.at(-1);
      if (parent?.kind !== 'element' || parent.node.type !== 'tabbed-pane') {
        diagnostics.push({ severity: 'error', message: '<fui-tab> must be a direct child of <fui-tabbed-pane>', line: tagLine });
      }
    }

    if (selfClosing) {
      attach(node);
    } else {
      stack.push({ kind: 'element', node, textParts: [] });
    }
  }

  while (stack.length > 0) {
    const open = stack.pop()!;
    if (open.kind === 'style') {
      diagnostics.push({ severity: 'error', message: 'Unclosed <fui-style> tag', line: open.line });
    } else {
      diagnostics.push({ severity: 'error', message: `Unclosed <fui-${open.node.type}> tag`, line: open.node.line });
      attach(open.node);
    }
  }

  return { styles, roots, diagnostics };
}
