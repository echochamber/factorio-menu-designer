// Multi-format blueprint parsers & canonical serializers: HTML (<fui-*>), YAML, and flib_gui-style Lua DSL.
import { LineCounter, isMap, isPair, isScalar, isSeq, parseDocument, stringify as stringifyYaml } from 'yaml';
import { parseBlueprint } from './parser.js';
import {
  CONTAINER_TYPES,
  ELEM_TYPES,
  ELEMENT_TYPES,
  TEXT_CAPTION_TYPES,
  type BlueprintDocument,
  type CustomStyleDef,
  type Diagnostic,
  type ElemType,
  type ElementNode,
  type ElementType,
} from './types.js';

export type BlueprintFormat = 'html' | 'yaml' | 'lua';

const ELEMENT_SET: ReadonlySet<string> = new Set(ELEMENT_TYPES);
const ELEM_TYPE_SET: ReadonlySet<string> = new Set(ELEM_TYPES);

const KNOWN_ELEMENT_KEYS: ReadonlySet<string> = new Set([
  'type',
  'name',
  'style',
  'direction',
  'caption',
  'tooltip',
  'sprite',
  'hovered_sprite',
  'clicked_sprite',
  'number',
  'column_count',
  'value',
  'text',
  'state',
  'items',
  'selected_index',
  'minimum_value',
  'maximum_value',
  'value_step',
  'elem_type',
  'elem_value',
  'switch_state',
  'allow_none_state',
  'left_label_caption',
  'right_label_caption',
  'left_label_tooltip',
  'right_label_tooltip',
  'enabled',
  'visible',
  'ignored_by_interaction',
  'tags',
  'preview_state',
  'children',
]);

function normalizeKey(key: string): string {
  return key.trim().toLowerCase().replace(/-/g, '_');
}

export function detectBlueprintFormat(source: string): BlueprintFormat {
  const lines = source.split('\n');
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('<!--') || line.startsWith('<')) return 'html';
    if (line.startsWith('--') || line.startsWith('return ') || line === 'return' || line.startsWith('{') || line.startsWith('local ')) {
      return 'lua';
    }
    return 'yaml';
  }
  return 'html';
}

// ---------------------------------------------------------------------------
// Shared object -> BlueprintDocument normalizer (used by YAML & Lua DSL)
// ---------------------------------------------------------------------------

interface PositionedObject {
  line: number;
  entries: { key: string; value: unknown; line: number }[];
  positional?: { value: unknown; line: number }[];
}

function asRecord(val: unknown): Record<string, unknown> | null {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return null;
  return val as Record<string, unknown>;
}

function toNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) return Number(val);
  return undefined;
}

function toBoolean(val: unknown): boolean | undefined {
  if (typeof val === 'boolean') return val;
  if (val === 'true') return true;
  if (val === 'false') return false;
  return undefined;
}

function normalizeStyleDef(raw: unknown, fallbackLine: number, diags: Diagnostic[]): CustomStyleDef | null {
  const obj = asRecord(raw);
  if (!obj) {
    diags.push({ severity: 'error', line: fallbackLine, message: 'Style entry must be an object/table.' });
    return null;
  }
  const line = typeof obj.__line === 'number' ? obj.__line : fallbackLine;
  let name = '';
  let type = '';
  let parent: string | undefined;
  const properties: Record<string, unknown> = {};

  for (const [k, v] of Object.entries(obj)) {
    if (k === '__line' || k === '__positional') continue;
    const nk = normalizeKey(k);
    if (nk === 'name') name = String(v ?? '');
    else if (nk === 'type') type = String(v ?? '');
    else if (nk === 'parent') parent = v !== undefined && v !== null ? String(v) : undefined;
    else if (nk === 'properties' && asRecord(v)) {
      for (const [pk, pv] of Object.entries(asRecord(v)!)) {
        if (pk === '__line' || pk === '__positional') continue;
        properties[normalizeKey(pk)] = pv;
      }
    } else {
      properties[nk] = v;
    }
  }

  if (!name) diags.push({ severity: 'error', line, message: 'Style definition requires a "name" field.' });
  if (!type) diags.push({ severity: 'error', line, message: `Style "${name || '(unnamed)'}" requires a "type" field.` });
  return { name, type, parent, properties, line };
}

function normalizeElementNode(raw: unknown, fallbackLine: number, diags: Diagnostic[]): ElementNode | null {
  const obj = asRecord(raw);
  if (!obj) {
    diags.push({ severity: 'error', line: fallbackLine, message: 'Element entry must be an object/table.' });
    return null;
  }
  const line = typeof obj.__line === 'number' ? obj.__line : fallbackLine;
  const rawType = typeof obj.type === 'string' ? obj.type.trim().toLowerCase() : '';
  if (!rawType) {
    diags.push({ severity: 'error', line, message: 'Element is missing a "type" field.' });
    return null;
  }
  if (!ELEMENT_SET.has(rawType)) {
    diags.push({ severity: 'error', line, message: `Unknown Factorio element type "${rawType}".` });
    return null;
  }

  const node: ElementNode = {
    type: rawType as ElementType,
    children: [],
    line,
  };

  let rawChildren: unknown[] = [];

  for (const [k, v] of Object.entries(obj)) {
    if (k === '__line') continue;
    if (k === '__positional') {
      if (Array.isArray(v)) rawChildren.push(...v);
      continue;
    }
    const nk = normalizeKey(k);
    if (!KNOWN_ELEMENT_KEYS.has(nk)) {
      diags.push({ severity: 'warning', line, message: `Unknown property "${k}" on ${node.type}.` });
      continue;
    }
    if (v === undefined || v === null) continue;

    switch (nk) {
      case 'type':
        break;
      case 'name':
        node.name = String(v);
        break;
      case 'style':
        node.style = String(v);
        break;
      case 'direction':
        if (v === 'horizontal' || v === 'vertical') node.direction = v;
        else diags.push({ severity: 'error', line, message: `Invalid direction "${String(v)}"; expected "horizontal" or "vertical".` });
        break;
      case 'caption':
        node.caption = String(v);
        break;
      case 'tooltip':
        node.tooltip = String(v);
        break;
      case 'sprite':
        node.sprite = String(v);
        break;
      case 'hovered_sprite':
        node.hoveredSprite = String(v);
        break;
      case 'clicked_sprite':
        node.clickedSprite = String(v);
        break;
      case 'number':
        node.number = toNumber(v);
        break;
      case 'column_count':
        node.columnCount = toNumber(v);
        break;
      case 'value':
        node.value = toNumber(v);
        break;
      case 'text':
        node.text = String(v);
        break;
      case 'state':
        node.state = toBoolean(v);
        break;
      case 'items':
        if (Array.isArray(v)) node.items = v.map((item) => String(item));
        else diags.push({ severity: 'error', line, message: '"items" must be a list of strings.' });
        break;
      case 'selected_index':
        node.selectedIndex = toNumber(v);
        break;
      case 'minimum_value':
        node.minimumValue = toNumber(v);
        break;
      case 'maximum_value':
        node.maximumValue = toNumber(v);
        break;
      case 'value_step':
        node.valueStep = toNumber(v);
        break;
      case 'elem_type': {
        const et = String(v);
        if (ELEM_TYPE_SET.has(et)) node.elemType = et as ElemType;
        else diags.push({ severity: 'error', line, message: `Invalid elem_type "${et}".` });
        break;
      }
      case 'elem_value':
        node.elemValue = String(v);
        break;
      case 'switch_state':
        if (v === 'left' || v === 'none' || v === 'right') node.switchState = v;
        else diags.push({ severity: 'error', line, message: `Invalid switch_state "${String(v)}"; expected "left", "none", or "right".` });
        break;
      case 'allow_none_state':
        node.allowNoneState = toBoolean(v);
        break;
      case 'left_label_caption':
        node.leftLabelCaption = String(v);
        break;
      case 'right_label_caption':
        node.rightLabelCaption = String(v);
        break;
      case 'left_label_tooltip':
        node.leftLabelTooltip = String(v);
        break;
      case 'right_label_tooltip':
        node.rightLabelTooltip = String(v);
        break;
      case 'enabled':
        node.enabled = toBoolean(v);
        break;
      case 'visible':
        node.visible = toBoolean(v);
        break;
      case 'ignored_by_interaction':
        node.ignoredByInteraction = toBoolean(v);
        break;
      case 'tags':
        if (asRecord(v)) {
          const clean: Record<string, unknown> = {};
          for (const [tk, tv] of Object.entries(asRecord(v)!)) {
            if (tk === '__line' || tk === '__positional') continue;
            clean[tk] = tv;
          }
          node.tags = clean;
        }
        break;
      case 'preview_state':
        node.previewState = String(v);
        break;
      case 'children':
        if (Array.isArray(v)) rawChildren.push(...v);
        else diags.push({ severity: 'error', line, message: '"children" must be a list of elements.' });
        break;
    }
  }

  if (rawChildren.length > 0) {
    if (!CONTAINER_TYPES.has(node.type)) {
      diags.push({ severity: 'error', line, message: `Element "${node.type}" cannot have children.` });
    } else {
      for (const childRaw of rawChildren) {
        const child = normalizeElementNode(childRaw, line, diags);
        if (child) node.children.push(child);
      }
    }
  }

  return node;
}

function normalizeRootDocument(top: unknown, diags: Diagnostic[]): BlueprintDocument {
  const styles: CustomStyleDef[] = [];
  const roots: ElementNode[] = [];

  if (Array.isArray(top)) {
    for (const item of top) {
      const el = normalizeElementNode(item, 1, diags);
      if (el) roots.push(el);
    }
    return { styles, roots, diagnostics: diags };
  }

  const obj = asRecord(top);
  if (!obj) {
    if (top !== null && top !== undefined) {
      diags.push({ severity: 'error', line: 1, message: 'Menu root must be an object/table.' });
    }
    return { styles, roots, diagnostics: diags };
  }

  // Case 1: direct root element ({ type: "frame", ... }).
  if (typeof obj.type === 'string') {
    const rootEl = normalizeElementNode(obj, typeof obj.__line === 'number' ? obj.__line : 1, diags);
    if (rootEl) roots.push(rootEl);
    return { styles, roots, diagnostics: diags };
  }

  // Case 2: bundle ({ styles?: [...], root?: {...}, roots?: [...] } or positional roots).
  if (Array.isArray(obj.styles)) {
    for (const st of obj.styles) {
      const parsed = normalizeStyleDef(st, 1, diags);
      if (parsed) styles.push(parsed);
    }
  } else if (asRecord(obj.styles)) {
    // Support keyed styles map: styles: { offer_card: { type: "frame_style", ... } }.
    for (const [sName, sVal] of Object.entries(asRecord(obj.styles)!)) {
      if (sName === '__line' || sName === '__positional') continue;
      const rec = asRecord(sVal);
      if (rec) {
        const parsed = normalizeStyleDef({ name: sName, ...rec }, typeof rec.__line === 'number' ? rec.__line : 1, diags);
        if (parsed) styles.push(parsed);
      }
    }
  }

  if (obj.root) {
    const rootEl = normalizeElementNode(obj.root, 1, diags);
    if (rootEl) roots.push(rootEl);
  }
  if (Array.isArray(obj.roots)) {
    for (const r of obj.roots) {
      const rootEl = normalizeElementNode(r, 1, diags);
      if (rootEl) roots.push(rootEl);
    }
  }
  if (Array.isArray(obj.__positional)) {
    for (const r of obj.__positional) {
      const rootEl = normalizeElementNode(r, 1, diags);
      if (rootEl) roots.push(rootEl);
    }
  }

  return { styles, roots, diagnostics: diags };
}

// ---------------------------------------------------------------------------
// YAML parser (with exact 1-based line numbers via yaml LineCounter)
// ---------------------------------------------------------------------------

function yamlNodeToValue(node: unknown, lineCounter: LineCounter): unknown {
  if (!node) return null;
  if (isScalar(node)) return node.value;
  if (isSeq(node)) {
    return node.items.map((item) => yamlNodeToValue(item, lineCounter));
  }
  if (isMap(node)) {
    const out: Record<string, unknown> = {};
    if (node.range) {
      out.__line = lineCounter.linePos(node.range[0]).line;
    }
    for (const item of node.items) {
      if (!isPair(item)) continue;
      const k = isScalar(item.key) ? String(item.key.value) : String(item.key ?? '');
      out[k] = yamlNodeToValue(item.value, lineCounter);
    }
    return out;
  }
  return null;
}

export function parseBlueprintYaml(source: string): BlueprintDocument {
  const diags: Diagnostic[] = [];
  if (!source.trim()) return { styles: [], roots: [], diagnostics: [] };

  const lineCounter = new LineCounter();
  const doc = parseDocument(source, { lineCounter });
  for (const err of doc.errors) {
    const pos = err.pos ? lineCounter.linePos(err.pos[0]).line : 1;
    diags.push({ severity: 'error', line: pos, message: err.message.split('\n')[0]! });
  }
  if (diags.length) return { styles: [], roots: [], diagnostics: diags };

  const top = yamlNodeToValue(doc.contents, lineCounter);
  return normalizeRootDocument(top, diags);
}

// ---------------------------------------------------------------------------
// Safe static Lua table literal parser (flib_gui style; zero code execution)
// ---------------------------------------------------------------------------

type LuaTokenKind = 'lbrace' | 'rbrace' | 'lbracket' | 'rbracket' | 'eq' | 'comma' | 'semi' | 'ident' | 'string' | 'number' | 'eof';

interface LuaToken {
  kind: LuaTokenKind;
  value: string;
  line: number;
}

function tokenizeLuaLiteral(source: string, diags: Diagnostic[]): LuaToken[] {
  const tokens: LuaToken[] = [];
  let i = 0;
  let line = 1;
  const len = source.length;

  while (i < len) {
    const ch = source[i]!;
    if (ch === '\n') {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Comments: --[[ ... ]] or -- ...
    if (ch === '-' && source[i + 1] === '-') {
      i += 2;
      if (source[i] === '[' && source[i + 1] === '[') {
        i += 2;
        while (i < len && !(source[i] === ']' && source[i + 1] === ']')) {
          if (source[i] === '\n') line++;
          i++;
        }
        i += 2;
      } else {
        while (i < len && source[i] !== '\n') i++;
      }
      continue;
    }

    if (ch === '{') { tokens.push({ kind: 'lbrace', value: '{', line }); i++; continue; }
    if (ch === '}') { tokens.push({ kind: 'rbrace', value: '}', line }); i++; continue; }
    if (ch === '[') { tokens.push({ kind: 'lbracket', value: '[', line }); i++; continue; }
    if (ch === ']') { tokens.push({ kind: 'rbracket', value: ']', line }); i++; continue; }
    if (ch === '=') { tokens.push({ kind: 'eq', value: '=', line }); i++; continue; }
    if (ch === ',') { tokens.push({ kind: 'comma', value: ',', line }); i++; continue; }
    if (ch === ';') { tokens.push({ kind: 'semi', value: ';', line }); i++; continue; }

    // Quoted string literal.
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const startLine = line;
      i++;
      let out = '';
      while (i < len && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < len) {
          const next = source[i + 1]!;
          if (next === 'n') out += '\n';
          else if (next === 't') out += '\t';
          else if (next === 'r') out += '\r';
          else out += next;
          i += 2;
          continue;
        }
        if (source[i] === '\n') line++;
        out += source[i]!;
        i++;
      }
      if (i >= len) {
        diags.push({ severity: 'error', line: startLine, message: 'Unterminated string literal.' });
        break;
      }
      i++; // closing quote
      tokens.push({ kind: 'string', value: out, line: startLine });
      continue;
    }

    // Number (including optional leading minus).
    if (/[0-9]/.test(ch) || (ch === '-' && i + 1 < len && /[0-9]/.test(source[i + 1]!))) {
      const start = i;
      if (ch === '-') i++;
      while (i < len && /[0-9.]/.test(source[i]!)) i++;
      tokens.push({ kind: 'number', value: source.slice(start, i), line });
      continue;
    }

    // Identifier / keyword.
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < len && /[a-zA-Z0-9_]/.test(source[i]!)) i++;
      tokens.push({ kind: 'ident', value: source.slice(start, i), line });
      continue;
    }

    diags.push({ severity: 'error', line, message: `Unexpected character "${ch}" in Lua menu definition.` });
    i++;
  }

  tokens.push({ kind: 'eof', value: '', line });
  return tokens;
}

export function parseBlueprintLuaDsl(source: string): BlueprintDocument {
  const diags: Diagnostic[] = [];
  if (!source.trim()) return { styles: [], roots: [], diagnostics: [] };

  const tokens = tokenizeLuaLiteral(source, diags);
  if (diags.length) return { styles: [], roots: [], diagnostics: diags };

  let pos = 0;
  const peek = (offset = 0) => tokens[Math.min(pos + offset, tokens.length - 1)]!;
  const next = () => tokens[pos++]!;

  // Optional leading "return".
  if (peek().kind === 'ident' && peek().value === 'return') {
    next();
  }

  const parseValue = (): unknown => {
    const tok = peek();
    if (tok.kind === 'lbrace') return parseTable();
    if (tok.kind === 'string') { next(); return tok.value; }
    if (tok.kind === 'number') { next(); return Number(tok.value); }
    if (tok.kind === 'ident') {
      next();
      if (tok.value === 'true') return true;
      if (tok.value === 'false') return false;
      if (tok.value === 'nil') return null;
      diags.push({ severity: 'error', line: tok.line, message: `Unsupported identifier "${tok.value}" in static Lua menu definition.` });
      return null;
    }
    diags.push({ severity: 'error', line: tok.line, message: `Expected value, found "${tok.value || 'end of file'}".` });
    return null;
  };

  const parseTable = (): unknown => {
    const open = next(); // '{'
    const keyed: Record<string, unknown> = { __line: open.line };
    const positional: unknown[] = [];
    let hasKeyed = false;

    while (peek().kind !== 'rbrace' && peek().kind !== 'eof') {
      // Keyed entry: ident = value
      if (peek().kind === 'ident' && peek(1).kind === 'eq') {
        const keyTok = next();
        next(); // '='
        keyed[keyTok.value] = parseValue();
        hasKeyed = true;
      } else if (peek().kind === 'lbracket') {
        // Bracketed key: ["foo"] = value or [1] = value
        next(); // '['
        const kTok = next();
        if (peek().kind !== 'rbracket') {
          diags.push({ severity: 'error', line: kTok.line, message: 'Expected "]" after table key.' });
          break;
        }
        next(); // ']'
        if (peek().kind !== 'eq') {
          diags.push({ severity: 'error', line: kTok.line, message: 'Expected "=" after table key.' });
          break;
        }
        next(); // '='
        const val = parseValue();
        if (kTok.kind === 'number') {
          positional.push(val);
        } else {
          keyed[kTok.value] = val;
          hasKeyed = true;
        }
      } else {
        positional.push(parseValue());
      }

      if (peek().kind === 'comma' || peek().kind === 'semi') {
        next();
      } else if (peek().kind !== 'rbrace') {
        diags.push({ severity: 'error', line: peek().line, message: `Expected "," or "}" in table, found "${peek().value || 'EOF'}".` });
        break;
      }
    }

    if (peek().kind === 'rbrace') {
      next();
    } else {
      diags.push({ severity: 'error', line: open.line, message: 'Unclosed "{" table.' });
    }

    if (!hasKeyed) return positional;
    if (positional.length > 0) keyed.__positional = positional;
    return keyed;
  };

  const top = parseValue();
  if (diags.length) return { styles: [], roots: [], diagnostics: diags };
  return normalizeRootDocument(top, diags);
}

export function parseBlueprintAuto(source: string, format?: BlueprintFormat): BlueprintDocument {
  const fmt = format ?? detectBlueprintFormat(source);
  if (fmt === 'yaml') return parseBlueprintYaml(source);
  if (fmt === 'lua') return parseBlueprintLuaDsl(source);
  return parseBlueprint(source);
}

// ---------------------------------------------------------------------------
// Canonical serializers (HTML, YAML, and flib_gui-style Lua DSL)
// ---------------------------------------------------------------------------

function escapeAttrDouble(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeText(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function serializeAttrHtml(name: string, val: unknown): string {
  if (typeof val === 'string') {
    return `${name}="${escapeAttrDouble(val)}"`;
  }
  const json = JSON.stringify(val);
  if (json.includes('"') && !json.includes("'")) {
    return `${name}='${json}'`;
  }
  return `${name}="${escapeAttrDouble(json)}"`;
}

function serializeStyleHtml(s: CustomStyleDef): string {
  const attrs: string[] = [
    serializeAttrHtml('name', s.name),
    serializeAttrHtml('type', s.type),
  ];
  if (s.parent) attrs.push(serializeAttrHtml('parent', s.parent));
  for (const [k, v] of Object.entries(s.properties)) {
    attrs.push(serializeAttrHtml(k, v));
  }
  return `<fui-style ${attrs.join(' ')} />`;
}

function serializeElementHtml(node: ElementNode, depth: number): string {
  const indent = '  '.repeat(depth);
  const tag = `fui-${node.type}`;
  const attrs: string[] = [];

  if (node.name) attrs.push(serializeAttrHtml('name', node.name));
  if (node.direction) attrs.push(serializeAttrHtml('direction', node.direction));
  if (node.style) attrs.push(serializeAttrHtml('style', node.style));
  if (node.columnCount !== undefined) attrs.push(serializeAttrHtml('column-count', String(node.columnCount)));
  if (node.sprite) attrs.push(serializeAttrHtml('sprite', node.sprite));
  if (node.hoveredSprite) attrs.push(serializeAttrHtml('hovered-sprite', node.hoveredSprite));
  if (node.clickedSprite) attrs.push(serializeAttrHtml('clicked-sprite', node.clickedSprite));
  if (node.number !== undefined) attrs.push(serializeAttrHtml('number', String(node.number)));
  if (node.value !== undefined) attrs.push(serializeAttrHtml('value', String(node.value)));
  if (node.text !== undefined) attrs.push(serializeAttrHtml('text', node.text));
  if (node.state !== undefined) attrs.push(serializeAttrHtml('state', String(node.state)));
  if (node.items !== undefined) attrs.push(serializeAttrHtml('items', node.items));
  if (node.selectedIndex !== undefined) attrs.push(serializeAttrHtml('selected-index', String(node.selectedIndex)));
  if (node.minimumValue !== undefined) attrs.push(serializeAttrHtml('minimum-value', String(node.minimumValue)));
  if (node.maximumValue !== undefined) attrs.push(serializeAttrHtml('maximum-value', String(node.maximumValue)));
  if (node.valueStep !== undefined) attrs.push(serializeAttrHtml('value-step', String(node.valueStep)));
  if (node.elemType !== undefined) attrs.push(serializeAttrHtml('elem-type', node.elemType));
  if (node.elemValue !== undefined) attrs.push(serializeAttrHtml('elem-value', node.elemValue));
  if (node.switchState !== undefined) attrs.push(serializeAttrHtml('switch-state', node.switchState));
  if (node.allowNoneState !== undefined) attrs.push(serializeAttrHtml('allow-none-state', String(node.allowNoneState)));
  if (node.leftLabelCaption !== undefined) attrs.push(serializeAttrHtml('left-label-caption', node.leftLabelCaption));
  if (node.rightLabelCaption !== undefined) attrs.push(serializeAttrHtml('right-label-caption', node.rightLabelCaption));
  if (node.leftLabelTooltip !== undefined) attrs.push(serializeAttrHtml('left-label-tooltip', node.leftLabelTooltip));
  if (node.rightLabelTooltip !== undefined) attrs.push(serializeAttrHtml('right-label-tooltip', node.rightLabelTooltip));
  if (node.enabled !== undefined) attrs.push(serializeAttrHtml('enabled', String(node.enabled)));
  if (node.visible !== undefined) attrs.push(serializeAttrHtml('visible', String(node.visible)));
  if (node.ignoredByInteraction !== undefined) {
    attrs.push(serializeAttrHtml('ignored-by-interaction', String(node.ignoredByInteraction)));
  }
  if (node.tooltip) attrs.push(serializeAttrHtml('tooltip', node.tooltip));
  if (node.tags) attrs.push(serializeAttrHtml('tags', node.tags));
  if (node.previewState) attrs.push(serializeAttrHtml('preview-state', node.previewState));

  const useInlineTextCaption =
    node.caption !== undefined &&
    TEXT_CAPTION_TYPES.has(node.type) &&
    node.type !== 'tab' &&
    node.children.length === 0;

  if (node.caption !== undefined && !useInlineTextCaption) {
    attrs.push(serializeAttrHtml('caption', node.caption));
  }

  const attrStr = attrs.length ? ` ${attrs.join(' ')}` : '';
  if (useInlineTextCaption) {
    return `${indent}<${tag}${attrStr}>${escapeText(node.caption!)}</${tag}>`;
  }
  if (node.children.length === 0) {
    return `${indent}<${tag}${attrStr} />`;
  }
  const inner = node.children.map((c) => serializeElementHtml(c, depth + 1)).join('\n');
  return `${indent}<${tag}${attrStr}>\n${inner}\n${indent}</${tag}>`;
}

export function serializeBlueprintHtml(doc: BlueprintDocument): string {
  const parts: string[] = [];
  if (doc.styles.length) {
    parts.push(doc.styles.map(serializeStyleHtml).join('\n'));
  }
  if (doc.roots.length) {
    parts.push(doc.roots.map((r) => serializeElementHtml(r, 0)).join('\n\n'));
  }
  return parts.join('\n\n');
}

function elementToPlainObject(node: ElementNode): Record<string, unknown> {
  const out: Record<string, unknown> = { type: node.type };
  if (node.name !== undefined) out.name = node.name;
  if (node.style !== undefined) out.style = node.style;
  if (node.direction !== undefined) out.direction = node.direction;
  if (node.caption !== undefined) out.caption = node.caption;
  if (node.tooltip !== undefined) out.tooltip = node.tooltip;
  if (node.sprite !== undefined) out.sprite = node.sprite;
  if (node.hoveredSprite !== undefined) out.hovered_sprite = node.hoveredSprite;
  if (node.clickedSprite !== undefined) out.clicked_sprite = node.clickedSprite;
  if (node.number !== undefined) out.number = node.number;
  if (node.columnCount !== undefined) out.column_count = node.columnCount;
  if (node.value !== undefined) out.value = node.value;
  if (node.text !== undefined) out.text = node.text;
  if (node.state !== undefined) out.state = node.state;
  if (node.items !== undefined) out.items = node.items;
  if (node.selectedIndex !== undefined) out.selected_index = node.selectedIndex;
  if (node.minimumValue !== undefined) out.minimum_value = node.minimumValue;
  if (node.maximumValue !== undefined) out.maximum_value = node.maximumValue;
  if (node.valueStep !== undefined) out.value_step = node.valueStep;
  if (node.elemType !== undefined) out.elem_type = node.elemType;
  if (node.elemValue !== undefined) out.elem_value = node.elemValue;
  if (node.switchState !== undefined) out.switch_state = node.switchState;
  if (node.allowNoneState !== undefined) out.allow_none_state = node.allowNoneState;
  if (node.leftLabelCaption !== undefined) out.left_label_caption = node.leftLabelCaption;
  if (node.rightLabelCaption !== undefined) out.right_label_caption = node.rightLabelCaption;
  if (node.leftLabelTooltip !== undefined) out.left_label_tooltip = node.leftLabelTooltip;
  if (node.rightLabelTooltip !== undefined) out.right_label_tooltip = node.rightLabelTooltip;
  if (node.enabled !== undefined) out.enabled = node.enabled;
  if (node.visible !== undefined) out.visible = node.visible;
  if (node.ignoredByInteraction !== undefined) out.ignored_by_interaction = node.ignoredByInteraction;
  if (node.tags !== undefined) out.tags = node.tags;
  if (node.previewState !== undefined) out.preview_state = node.previewState;
  if (node.children.length > 0) out.children = node.children.map(elementToPlainObject);
  return out;
}

function styleToPlainObject(s: CustomStyleDef): Record<string, unknown> {
  const out: Record<string, unknown> = { name: s.name, type: s.type };
  if (s.parent !== undefined) out.parent = s.parent;
  for (const [k, v] of Object.entries(s.properties)) {
    out[k] = v;
  }
  return out;
}

export function serializeBlueprintYaml(doc: BlueprintDocument): string {
  const payload: Record<string, unknown> = {};
  if (doc.styles.length) {
    payload.styles = doc.styles.map(styleToPlainObject);
  }
  if (doc.roots.length === 1) {
    if (!doc.styles.length) {
      return stringifyYaml(elementToPlainObject(doc.roots[0]!), { indent: 2, lineWidth: 100 });
    }
    payload.root = elementToPlainObject(doc.roots[0]!);
  } else if (doc.roots.length > 1) {
    payload.roots = doc.roots.map(elementToPlainObject);
  }
  return stringifyYaml(payload, { indent: 2, lineWidth: 100 });
}

function luaQuote(val: string): string {
  return `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`;
}

function luaKey(key: string): string {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key) ? key : `[${luaQuote(key)}]`;
}

function formatLuaScalarOrInline(val: unknown): string | null {
  if (typeof val === 'string') return luaQuote(val);
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (val === null || val === undefined) return 'nil';
  if (Array.isArray(val) && val.every((x) => typeof x === 'string' || typeof x === 'number' || typeof x === 'boolean')) {
    return `{ ${val.map((x) => formatLuaScalarOrInline(x)).join(', ')} }`;
  }
  if (asRecord(val)) {
    const entries = Object.entries(asRecord(val)!);
    if (entries.length <= 3 && entries.every(([, v]) => typeof v !== 'object' || v === null)) {
      return `{ ${entries.map(([k, v]) => `${luaKey(k)} = ${formatLuaScalarOrInline(v)}`).join(', ')} }`;
    }
  }
  return null;
}

function serializeLuaObject(obj: Record<string, unknown>, depth: number): string {
  const indent = '  '.repeat(depth);
  const childIndent = '  '.repeat(depth + 1);
  const entries = Object.entries(obj);
  if (!entries.length) return '{}';

  const lines: string[] = ['{'];
  for (const [k, v] of entries) {
    const inline = formatLuaScalarOrInline(v);
    if (inline !== null) {
      lines.push(`${childIndent}${luaKey(k)} = ${inline},`);
    } else if (Array.isArray(v)) {
      lines.push(`${childIndent}${luaKey(k)} = {`);
      for (const item of v) {
        if (asRecord(item)) {
          lines.push(`${'  '.repeat(depth + 2)}${serializeLuaObject(asRecord(item)!, depth + 2)},`);
        } else {
          lines.push(`${'  '.repeat(depth + 2)}${formatLuaScalarOrInline(item) ?? 'nil'},`);
        }
      }
      lines.push(`${childIndent}},`);
    } else if (asRecord(v)) {
      lines.push(`${childIndent}${luaKey(k)} = ${serializeLuaObject(asRecord(v)!, depth + 1)},`);
    }
  }
  lines.push(`${indent}}`);
  return lines.join('\n');
}

/** Emits flib_gui-style Lua table specification formatted in Factorio/StyLua 2-space style. */
export function serializeBlueprintLuaDsl(doc: BlueprintDocument): string {
  if (!doc.styles.length && doc.roots.length === 1) {
    return `return ${serializeLuaObject(elementToPlainObject(doc.roots[0]!), 0)}\n`;
  }
  const payload: Record<string, unknown> = {};
  if (doc.styles.length) payload.styles = doc.styles.map(styleToPlainObject);
  if (doc.roots.length === 1) payload.root = elementToPlainObject(doc.roots[0]!);
  else if (doc.roots.length > 1) payload.roots = doc.roots.map(elementToPlainObject);
  return `return ${serializeLuaObject(payload, 0)}\n`;
}

export function serializeBlueprint(doc: BlueprintDocument, format: BlueprintFormat): string {
  if (format === 'yaml') return serializeBlueprintYaml(doc);
  if (format === 'lua') return serializeBlueprintLuaDsl(doc);
  return serializeBlueprintHtml(doc);
}
