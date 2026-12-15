import {
  ELEM_TYPES,
  ELEMENT_TYPES,
  defaultStyleForElement,
  isStyleTypeCompatible,
  type BlueprintFormat,
  type ElementType,
} from '@echochamber/factorio-menu-designer';

export const PAGE_SIZE = 300;
export const SCALE_STEPS = [1, 1.5, 2] as const;

/**
 * Single-letter abbreviations for Factorio sprite category prefixes before "/".
 * Conflicts resolved:
 * - "item" (i/) vs "item-group" (g/ for group)
 * - "technology" (t/) vs "tile" (l/ for land/tile)
 */
export const ICON_PREFIX_ABBREV: Readonly<Record<string, string>> = {
  entity: 'e',
  fluid: 'f',
  item: 'i',
  'item-group': 'g',
  quality: 'q',
  recipe: 'r',
  'space-location': 's',
  technology: 't',
  tile: 'l',
  utility: 'u',
  'virtual-signal': 'v',
};

const KNOWN_ELEMENT_TYPES: ReadonlySet<string> = new Set(ELEMENT_TYPES);

export function iconCategoryPrefix(category: string): string {
  const mapped = ICON_PREFIX_ABBREV[category];
  if (mapped) return mapped;
  return category ? category[0]!.toLowerCase() : '';
}

export function abbreviateIconPath(name: string): string {
  const slash = name.indexOf('/');
  if (slash <= 0) return name;
  const cat = name.slice(0, slash);
  const rest = name.slice(slash + 1);
  return `${iconCategoryPrefix(cat)}/${rest}`;
}

export function formatIconCategoryLabel(category: string, count: number): string {
  if (category === 'sprite') return `sprite (${count})`;
  return `${iconCategoryPrefix(category)}/ ${category} (${count})`;
}

export function nextScale(current: number): number {
  const idx = SCALE_STEPS.findIndex((s) => Math.abs(s - current) < 0.001);
  if (idx === -1) return SCALE_STEPS[0];
  return SCALE_STEPS[(idx + 1) % SCALE_STEPS.length]!;
}

function isWordBoundary(ch: string): boolean {
  return ch === '/' || ch === '-' || ch === '_' || ch === ' ' || ch === '.';
}

function scoreToken(token: string, target: string): number | null {
  if (!token) return 0;
  if (token.length > target.length) return null;
  if (token === target) return 1000;

  let tIdx = 0;
  let score = 0;
  let consecutive = 0;
  let lastMatch = -2;

  for (let i = 0; i < token.length; i++) {
    const ch = token[i]!;
    let found = -1;
    let bestBoundary = -1;

    // Prefer a word-boundary or consecutive match when scanning forward.
    for (let j = tIdx; j < target.length; j++) {
      if (target[j] !== ch) continue;
      if (found === -1) found = j;
      if (j === lastMatch + 1) {
        found = j;
        break;
      }
      if (j === 0 || isWordBoundary(target[j - 1]!)) {
        bestBoundary = j;
        break;
      }
    }

    if (found === -1) return null;
    const pos = bestBoundary !== -1 && lastMatch + 1 !== found ? bestBoundary : found;

    score += 10;
    if (pos === 0) score += 20;
    if (pos > 0 && isWordBoundary(target[pos - 1]!)) score += 14;
    if (pos === lastMatch + 1) {
      consecutive++;
      score += 12 + Math.min(consecutive * 3, 18);
    } else {
      consecutive = 0;
      if (lastMatch >= 0) score -= Math.min(pos - lastMatch - 1, 10);
    }

    lastMatch = pos;
    tIdx = pos + 1;
  }

  if (target.startsWith(token)) score += 45;
  score -= Math.min(target.length, 80) * 0.15;
  return score;
}

/**
 * Multi-token subsequence fuzzy scorer (case-insensitive).
 * Returns null if any whitespace-separated token does not match.
 */
export function fuzzyScore(query: string, target: string): number | null {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return 0;
  const hay = target.toLowerCase();
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  let total = 0;
  for (const token of tokens) {
    const s = scoreToken(token, hay);
    if (s === null) return null;
    total += s;
  }
  return total;
}

export function fuzzyScoreAny(query: string, candidates: readonly string[]): number | null {
  const trimmed = query.trim();
  if (!trimmed) return 0;
  let best: number | null = null;
  for (const cand of candidates) {
    const s = fuzzyScore(trimmed, cand);
    if (s !== null && (best === null || s > best)) best = s;
  }
  return best;
}

export interface PageResult<T> {
  items: T[];
  page: number;
  totalPages: number;
  total: number;
  start: number;
  end: number;
  pageSize: number;
}

export function paginate<T>(items: readonly T[], page: number, pageSize = PAGE_SIZE): PageResult<T> {
  const safeSize = Math.max(1, pageSize);
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.max(1, Math.min(Math.floor(page) || 1, totalPages));
  const startIdx = (safePage - 1) * safeSize;
  const endIdx = Math.min(total, startIdx + safeSize);
  return {
    items: items.slice(startIdx, endIdx),
    page: safePage,
    totalPages,
    total,
    start: total === 0 ? 0 : startIdx + 1,
    end: endIdx,
    pageSize: safeSize,
  };
}

export interface SelectedElement {
  format: BlueprintFormat;
  tag: string;
  /** Offset and length of the element type token (used for fallback hover highlight). */
  highlightStart: number;
  highlightEnd: number;
  elementType: ElementType;
  direction?: 'horizontal' | 'vertical';
  currentStyle: string | null;
  effectiveStyle: string;
  supportsSprite: boolean;
  currentSprite: string | null;
  tagStart: number;
  tagEnd: number;
  selfClosing: boolean;
  styleValueStart: number | null;
  styleValueEnd: number | null;
  spriteValueStart: number | null;
  spriteValueEnd: number | null;
  line: number;
  /** Insertion anchor + indentation for YAML/Lua when adding a missing style/sprite field. */
  insertOffset?: number;
  insertIndent?: string;
}

interface ParsedAttr {
  name: string;
  value: string;
  valueStart: number;
  valueEnd: number;
}

function parseOpeningTagAttrs(source: string, bodyStart: number, bodyEnd: number): ParsedAttr[] {
  const attrs: ParsedAttr[] = [];
  let i = bodyStart;
  while (i < bodyEnd) {
    while (i < bodyEnd && /\s/.test(source[i]!)) i++;
    if (i >= bodyEnd || source[i] === '/') break;

    const nameStart = i;
    while (i < bodyEnd && !/[\s=/>]/.test(source[i]!)) i++;
    const name = source.slice(nameStart, i).toLowerCase();
    if (!name) {
      i++;
      continue;
    }

    while (i < bodyEnd && /\s/.test(source[i]!)) i++;
    if (i >= bodyEnd || source[i] !== '=') continue;
    i++; // skip '='
    while (i < bodyEnd && /\s/.test(source[i]!)) i++;
    if (i >= bodyEnd) break;

    const quote = source[i];
    if (quote === '"' || quote === "'") {
      i++;
      const valueStart = i;
      while (i < bodyEnd && source[i] !== quote) i++;
      const valueEnd = i;
      if (i < bodyEnd && source[i] === quote) i++;
      attrs.push({ name, value: source.slice(valueStart, valueEnd), valueStart, valueEnd });
    } else {
      const valueStart = i;
      while (i < bodyEnd && !/[\s/>]/.test(source[i]!)) i++;
      const valueEnd = i;
      attrs.push({ name, value: source.slice(valueStart, valueEnd), valueStart, valueEnd });
    }
  }
  return attrs;
}

function lineNumberAt(source: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < source.length; i++) {
    if (source[i] === '\n') line++;
  }
  return line;
}

/**
 * Finds the innermost known Factorio element at or enclosing cursorOffset (HTML, YAML, or Lua DSL).
 */
export function findElementAtCursor(
  source: string,
  cursorOffset: number,
  format: BlueprintFormat = 'html',
): SelectedElement | null {
  if (format === 'yaml') return findYamlElementAtCursor(source, cursorOffset);
  if (format === 'lua') return findLuaElementAtCursor(source, cursorOffset);
  return findHtmlElementAtCursor(source, cursorOffset);
}

function findHtmlElementAtCursor(source: string, cursorOffset: number): SelectedElement | null {
  const cursor = Math.max(0, Math.min(cursorOffset, source.length));
  const stack: SelectedElement[] = [];
  let i = 0;

  while (i < source.length) {
    const lt = source.indexOf('<', i);
    if (lt === -1) break;

    // Skip HTML comments.
    if (source.startsWith('<!--', lt)) {
      const endComment = source.indexOf('-->', lt + 4);
      i = endComment === -1 ? source.length : endComment + 3;
      continue;
    }

    // Find closing '>' outside quoted attribute values.
    let gt = -1;
    let quote: string | null = null;
    for (let j = lt + 1; j < source.length; j++) {
      const ch = source[j]!;
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        gt = j;
        break;
      }
    }
    if (gt === -1) break;

    const tagStart = lt;
    const tagEnd = gt + 1;
    const raw = source.slice(lt + 1, gt);
    const trimmed = raw.trim();

    if (trimmed.startsWith('/')) {
      const closeName = trimmed.slice(1).trim().toLowerCase();
      // If cursor is before this closing tag or inside it, the top of stack covers it.
      if (cursor <= tagEnd) {
        // Match the closing tag if cursor is inside it; otherwise return innermost open element.
        if (cursor >= tagStart) {
          for (let k = stack.length - 1; k >= 0; k--) {
            if (stack[k]!.tag === closeName) return stack[k]!;
          }
        }
        return stack.length ? stack[stack.length - 1]! : null;
      }
      for (let k = stack.length - 1; k >= 0; k--) {
        if (stack[k]!.tag === closeName) {
          stack.splice(k);
          break;
        }
      }
      i = tagEnd;
      continue;
    }

    // Cursor sits before this opening tag: return innermost open ancestor.
    if (cursor < tagStart) {
      return stack.length ? stack[stack.length - 1]! : null;
    }

    const nameMatch = /^([a-zA-Z][\w-]*)/.exec(trimmed);
    const tagName = nameMatch ? nameMatch[1]!.toLowerCase() : '';
    const selfClosing = trimmed.endsWith('/');
    const elementType = tagName.startsWith('fui-') ? tagName.slice(4) : '';

    if (KNOWN_ELEMENT_TYPES.has(elementType)) {
      const namePosInSource = source.indexOf(nameMatch![1]!, lt + 1);
      const bodyStart = namePosInSource + nameMatch![1]!.length;
      const bodyEnd = selfClosing ? source.lastIndexOf('/', gt) : gt;
      const attrs = parseOpeningTagAttrs(source, bodyStart, bodyEnd);
      const styleAttr = attrs.find((a) => a.name === 'style');
      const spriteAttr = attrs.find((a) => a.name === 'sprite');
      const dirAttr = attrs.find((a) => a.name === 'direction');
      const direction =
        dirAttr?.value === 'horizontal' || dirAttr?.value === 'vertical' ? dirAttr.value : undefined;
      const typedElement = elementType as ElementType;
      const supportsSprite =
        typedElement === 'sprite' || typedElement === 'sprite-button' || Boolean(spriteAttr);
      const elem: SelectedElement = {
        format: 'html',
        tag: tagName,
        highlightStart: namePosInSource,
        highlightEnd: namePosInSource + tagName.length,
        elementType: typedElement,
        direction,
        currentStyle: styleAttr ? styleAttr.value : null,
        effectiveStyle: styleAttr?.value || defaultStyleForElement({ type: typedElement, direction }),
        supportsSprite,
        currentSprite: spriteAttr ? spriteAttr.value : null,
        tagStart,
        tagEnd,
        selfClosing,
        styleValueStart: styleAttr ? styleAttr.valueStart : null,
        styleValueEnd: styleAttr ? styleAttr.valueEnd : null,
        spriteValueStart: spriteAttr ? spriteAttr.valueStart : null,
        spriteValueEnd: spriteAttr ? spriteAttr.valueEnd : null,
        line: lineNumberAt(source, tagStart),
      };

      if (cursor >= tagStart && cursor <= tagEnd) {
        return elem;
      }
      if (!selfClosing) {
        stack.push(elem);
      }
    }

    i = tagEnd;
  }

  return stack.length ? stack[stack.length - 1]! : null;
}

function unquoteScalar(raw: string): { value: string; innerStartOffset: number; innerEndOffset: number } {
  const trimmed = raw.trim();
  const leadSpaces = raw.indexOf(trimmed);
  if (trimmed.length >= 2 && ((trimmed[0] === '"' && trimmed[trimmed.length - 1] === '"') || (trimmed[0] === "'" && trimmed[trimmed.length - 1] === "'"))) {
    return {
      value: trimmed.slice(1, -1),
      innerStartOffset: leadSpaces + 1,
      innerEndOffset: leadSpaces + trimmed.length - 1,
    };
  }
  return {
    value: trimmed,
    innerStartOffset: leadSpaces,
    innerEndOffset: leadSpaces + trimmed.length,
  };
}

function findYamlElementAtCursor(source: string, cursorOffset: number): SelectedElement | null {
  const cursor = Math.max(0, Math.min(cursorOffset, source.length));
  const lines = source.split('\n');
  const lineStarts: number[] = [];
  let acc = 0;
  for (const l of lines) {
    lineStarts.push(acc);
    acc += l.length + 1;
  }

  let curLineIdx = 0;
  for (let i = 0; i < lineStarts.length; i++) {
    if (lineStarts[i]! <= cursor) curLineIdx = i;
    else break;
  }

  const keyIndent = (line: string): number => {
    const m = /^(\s*)(?:-\s+)?/.exec(line);
    return m ? m[0]!.length : 0;
  };
  const baseIndent = (line: string): number => {
    const m = /^(\s*)/.exec(line);
    return m ? m[1]!.length : 0;
  };

  // Scan upward from curLineIdx to find the nearest enclosing mapping block with a known "type: <elem>".
  let typeLineIdx = -1;
  let blockIndent = -1;
  let curMinIndent = Number.POSITIVE_INFINITY;

  for (let i = curLineIdx; i >= 0; i--) {
    const line = lines[i]!;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const ki = keyIndent(line);
    const bi = baseIndent(line);
    if (i < curLineIdx && bi > curMinIndent) continue;
    curMinIndent = Math.min(curMinIndent, ki);

    const m = /^(\s*(?:-\s+)?)type\s*:\s*(.+)$/.exec(line);
    if (m) {
      const parsed = unquoteScalar(m[2]!.replace(/\s+#.*$/, ''));
      if (KNOWN_ELEMENT_TYPES.has(parsed.value)) {
        typeLineIdx = i;
        blockIndent = ki;
        break;
      }
    }
    if (/^\s*-\s+/.test(line) && i < curLineIdx && ki <= curMinIndent) {
      // Stepped above a sibling list item without finding type; keep walking up to parent container.
      curMinIndent = Math.min(curMinIndent, bi);
    }
  }

  if (typeLineIdx === -1) return null;

  // Determine the full extent of this YAML mapping's own properties (same keyIndent).
  let blockStart = typeLineIdx;
  while (blockStart > 0) {
    const prev = lines[blockStart - 1]!;
    if (!prev.trim() || prev.trim().startsWith('#')) {
      blockStart--;
      continue;
    }
    if (keyIndent(prev) === blockIndent && !/^\s*-\s+/.test(lines[blockStart]!)) {
      blockStart--;
      if (/^\s*-\s+/.test(prev)) break;
    } else {
      break;
    }
  }

  let blockEnd = typeLineIdx;
  for (let i = typeLineIdx + 1; i < lines.length; i++) {
    const l = lines[i]!;
    const tr = l.trim();
    if (!tr || tr.startsWith('#')) {
      blockEnd = i;
      continue;
    }
    const bi = baseIndent(l);
    if (bi < blockIndent) break;
    if (bi === blockIndent && /^\s*-\s+/.test(l)) break;
    blockEnd = i;
  }

  const typeLine = lines[typeLineIdx]!;
  const typeMatch = /^(\s*(?:-\s+)?)type\s*:\s*(.+)$/.exec(typeLine)!;
  const typeValRaw = typeMatch[2]!.replace(/\s+#.*$/, '');
  const typeUnquoted = unquoteScalar(typeValRaw);
  const typeValCol = typeLine.indexOf(typeValRaw, typeMatch[1]!.length + 5);
  const highlightStart = lineStarts[typeLineIdx]! + typeValCol + typeUnquoted.innerStartOffset;
  const highlightEnd = lineStarts[typeLineIdx]! + typeValCol + typeUnquoted.innerEndOffset;
  const elementType = typeUnquoted.value as ElementType;

  let currentStyle: string | null = null;
  let styleValueStart: number | null = null;
  let styleValueEnd: number | null = null;
  let currentSprite: string | null = null;
  let spriteValueStart: number | null = null;
  let spriteValueEnd: number | null = null;
  let direction: 'horizontal' | 'vertical' | undefined;

  for (let i = blockStart; i <= blockEnd; i++) {
    const l = lines[i]!;
    if (keyIndent(l) !== blockIndent) continue;
    const pm = /^(\s*(?:-\s+)?)([a-zA-Z_-]+)\s*:\s*(.+)$/.exec(l);
    if (!pm) continue;
    const key = pm[2]!.toLowerCase().replace(/-/g, '_');
    const rawVal = pm[3]!.replace(/\s+#.*$/, '');
    const uq = unquoteScalar(rawVal);
    const valCol = l.indexOf(rawVal, pm[1]!.length + pm[2]!.length + 1);
    const vStart = lineStarts[i]! + valCol + uq.innerStartOffset;
    const vEnd = lineStarts[i]! + valCol + uq.innerEndOffset;

    if (key === 'style') {
      currentStyle = uq.value;
      styleValueStart = vStart;
      styleValueEnd = vEnd;
    } else if (key === 'sprite') {
      currentSprite = uq.value;
      spriteValueStart = vStart;
      spriteValueEnd = vEnd;
    } else if (key === 'direction' && (uq.value === 'horizontal' || uq.value === 'vertical')) {
      direction = uq.value;
    }
  }

  const tagStart = lineStarts[typeLineIdx]! + blockIndent;
  const tagEnd = lineStarts[typeLineIdx]! + typeLine.length;

  return {
    format: 'yaml',
    tag: `fui-${elementType}`,
    highlightStart,
    highlightEnd,
    elementType,
    direction,
    currentStyle,
    effectiveStyle: currentStyle || defaultStyleForElement({ type: elementType, direction }),
    supportsSprite: elementType === 'sprite' || elementType === 'sprite-button' || currentSprite !== null,
    currentSprite,
    tagStart,
    tagEnd,
    selfClosing: false,
    styleValueStart,
    styleValueEnd,
    spriteValueStart,
    spriteValueEnd,
    line: typeLineIdx + 1,
    insertOffset: tagEnd,
    insertIndent: ' '.repeat(blockIndent),
  };
}

function findLuaElementAtCursor(source: string, cursorOffset: number): SelectedElement | null {
  const cursor = Math.max(0, Math.min(cursorOffset, source.length));

  // Find all matched { ... } table ranges in the source (ignoring strings and -- comments).
  const stack: number[] = [];
  const tables: { start: number; end: number }[] = [];
  let i = 0;
  const len = source.length;

  while (i < len) {
    const ch = source[i]!;
    if (ch === '-' && source[i + 1] === '-') {
      i += 2;
      if (source[i] === '[' && source[i + 1] === '[') {
        i += 2;
        while (i < len && !(source[i] === ']' && source[i + 1] === ']')) i++;
        i += 2;
      } else {
        while (i < len && source[i] !== '\n') i++;
      }
      continue;
    }
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      while (i < len && source[i] !== q) {
        if (source[i] === '\\') i += 2;
        else i++;
      }
      i++;
      continue;
    }
    if (ch === '{') {
      stack.push(i);
    } else if (ch === '}' && stack.length) {
      const start = stack.pop()!;
      tables.push({ start, end: i + 1 });
    }
    i++;
  }

  // Filter to tables enclosing cursor, innermost first.
  const enclosing = tables
    .filter((t) => t.start <= cursor && cursor <= t.end)
    .sort((a, b) => a.end - a.start - (b.end - b.start));

  // Extract top-level key = "value" fields inside a single table body (skipping nested { ... }).
  const scanTopLevelFields = (tableStart: number, tableEnd: number) => {
    const fields = new Map<string, { value: string; valueStart: number; valueEnd: number; fieldEnd: number }>();
    let depth = 0;
    let p = tableStart + 1;
    const stop = tableEnd - 1;
    while (p < stop) {
      const ch = source[p]!;
      if (ch === '-' && source[p + 1] === '-') {
        while (p < stop && source[p] !== '\n') p++;
        continue;
      }
      if (ch === '"' || ch === "'") {
        const q = ch;
        p++;
        while (p < stop && source[p] !== q) {
          if (source[p] === '\\') p += 2;
          else p++;
        }
        p++;
        continue;
      }
      if (ch === '{') { depth++; p++; continue; }
      if (ch === '}') { depth--; p++; continue; }
      if (depth === 0 && /[a-zA-Z_]/.test(ch)) {
        const keyStart = p;
        while (p < stop && /[a-zA-Z0-9_]/.test(source[p]!)) p++;
        const key = source.slice(keyStart, p);
        let q = p;
        while (q < stop && /\s/.test(source[q]!)) q++;
        if (source[q] === '=') {
          q++;
          while (q < stop && /\s/.test(source[q]!)) q++;
          if (source[q] === '"' || source[q] === "'") {
            const quote = source[q]!;
            const vStart = q + 1;
            q++;
            while (q < stop && source[q] !== quote) {
              if (source[q] === '\\') q += 2;
              else q++;
            }
            const vEnd = q;
            const fieldEnd = q + 1 < stop && source[q + 1] === ',' ? q + 2 : q + 1;
            fields.set(key, { value: source.slice(vStart, vEnd), valueStart: vStart, valueEnd: vEnd, fieldEnd });
            p = q + 1;
            continue;
          }
        }
      }
      p++;
    }
    return fields;
  };

  for (const tbl of enclosing) {
    const fields = scanTopLevelFields(tbl.start, tbl.end);
    const typeField = fields.get('type');
    if (!typeField || !KNOWN_ELEMENT_TYPES.has(typeField.value)) continue;

    const elementType = typeField.value as ElementType;
    const styleField = fields.get('style');
    const spriteField = fields.get('sprite');
    const dirField = fields.get('direction');
    const direction =
      dirField?.value === 'horizontal' || dirField?.value === 'vertical' ? dirField.value : undefined;

    // Determine indentation of the "type =" line for inserting new fields cleanly.
    const lineStart = source.lastIndexOf('\n', typeField.valueStart) + 1;
    const indentMatch = /^(\s*)/.exec(source.slice(lineStart, typeField.valueStart));
    const multiline = source.slice(tbl.start, tbl.end).includes('\n');

    return {
      format: 'lua',
      tag: `fui-${elementType}`,
      highlightStart: typeField.valueStart,
      highlightEnd: typeField.valueEnd,
      elementType,
      direction,
      currentStyle: styleField ? styleField.value : null,
      effectiveStyle: styleField?.value || defaultStyleForElement({ type: elementType, direction }),
      supportsSprite: elementType === 'sprite' || elementType === 'sprite-button' || Boolean(spriteField),
      currentSprite: spriteField ? spriteField.value : null,
      tagStart: typeField.valueStart,
      tagEnd: tbl.end,
      selfClosing: false,
      styleValueStart: styleField ? styleField.valueStart : null,
      styleValueEnd: styleField ? styleField.valueEnd : null,
      spriteValueStart: spriteField ? spriteField.valueStart : null,
      spriteValueEnd: spriteField ? spriteField.valueEnd : null,
      line: lineNumberAt(source, typeField.valueStart),
      insertOffset: typeField.fieldEnd,
      insertIndent: multiline ? (indentMatch?.[1] ?? '  ') : '',
    };
  }

  return null;
}

export interface AttributeEditResult {
  from: number;
  to: number;
  insert: string;
  nextCursor: number;
  nextSource: string;
}

export function computeAttributeEditSpan(
  source: string,
  sel: SelectedElement,
  attrName: string,
  valueStart: number | null,
  valueEnd: number | null,
  value: string,
): AttributeEditResult {
  if (valueStart !== null && valueEnd !== null) {
    const nextSource = source.slice(0, valueStart) + value + source.slice(valueEnd);
    return {
      from: valueStart,
      to: valueEnd,
      insert: value,
      nextCursor: valueStart + value.length,
      nextSource,
    };
  }

  if (sel.format === 'yaml') {
    const at = sel.insertOffset ?? sel.tagEnd;
    const indent = sel.insertIndent ?? '';
    const inserted = `\n${indent}${attrName}: ${value}`;
    return {
      from: at,
      to: at,
      insert: inserted,
      nextCursor: at + inserted.length,
      nextSource: source.slice(0, at) + inserted + source.slice(at),
    };
  }

  if (sel.format === 'lua') {
    const at = sel.insertOffset ?? sel.tagEnd - 1;
    const indent = sel.insertIndent ?? '';
    const hasTrailingComma = at > 0 && source[at - 1] === ',';
    const prefix = hasTrailingComma ? '' : ',';
    const inserted = indent
      ? `${prefix}\n${indent}${attrName} = "${value}",`
      : `${prefix} ${attrName} = "${value}"`;
    return {
      from: at,
      to: at,
      insert: inserted,
      nextCursor: at + inserted.length - (indent ? 2 : 1),
      nextSource: source.slice(0, at) + inserted + source.slice(at),
    };
  }

  const closeIdx = sel.selfClosing
    ? source.lastIndexOf('/', sel.tagEnd - 1)
    : sel.tagEnd - 1;
  const before = source.slice(0, closeIdx);
  const after = source.slice(closeIdx);
  const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
  const trailingSpace = sel.selfClosing && !/^\s/.test(after) ? ' ' : '';
  const inserted = `${needsLeadingSpace ? ' ' : ''}${attrName}="${value}"${trailingSpace}`;
  return {
    from: closeIdx,
    to: closeIdx,
    insert: inserted,
    nextCursor: before.length + inserted.length - (trailingSpace ? 2 : 1),
    nextSource: before + inserted + after,
  };
}

export function applyStyleToElement(
  source: string,
  sel: SelectedElement,
  styleName: string,
): AttributeEditResult {
  return computeAttributeEditSpan(source, sel, 'style', sel.styleValueStart, sel.styleValueEnd, styleName);
}

export function applySpriteToElement(
  source: string,
  sel: SelectedElement,
  spritePath: string,
): AttributeEditResult {
  return computeAttributeEditSpan(source, sel, 'sprite', sel.spriteValueStart, sel.spriteValueEnd, spritePath);
}

export function isStyleCompatibleWithSelection(
  sel: Pick<SelectedElement, 'elementType' | 'direction'>,
  styleType: string,
): boolean {
  if (sel.elementType === 'flow' && sel.direction === 'horizontal') {
    return styleType === 'horizontal_flow_style' || styleType === 'flow_style';
  }
  if (sel.elementType === 'flow' && sel.direction === 'vertical') {
    return styleType === 'vertical_flow_style' || styleType === 'flow_style';
  }
  return isStyleTypeCompatible(sel.elementType, styleType);
}

export interface SearchShortcutCandidate<T> {
  active: boolean;
  priority: number;
  target: T;
}

/**
 * Picks the highest-priority open fuzzy-search input so foreground overlays (modals/popovers)
 * always win over background tabs when the user presses "/".
 */
export function resolveSlashSearchTarget<T>(candidates: readonly SearchShortcutCandidate<T>[]): T | null {
  let best: SearchShortcutCandidate<T> | null = null;
  for (const c of candidates) {
    if (!c.active) continue;
    if (!best || c.priority > best.priority) best = c;
  }
  return best ? best.target : null;
}

export function isEditableEventTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean; closest?: (sel: string) => unknown };
  const tag = (el.tagName ?? '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.closest === 'function' && el.closest('[contenteditable="true"], .cm-content')) return true;
  return false;
}

export const FACTORIO_FONTS: readonly { name: string; sampleSize: string; bold?: boolean }[] = [
  { name: 'default', sampleSize: '14px' },
  { name: 'default-semibold', sampleSize: '14px', bold: true },
  { name: 'default-bold', sampleSize: '14px', bold: true },
  { name: 'default-small', sampleSize: '12px' },
  { name: 'default-small-semibold', sampleSize: '12px', bold: true },
  { name: 'default-small-bold', sampleSize: '12px', bold: true },
  { name: 'default-large', sampleSize: '16px' },
  { name: 'default-large-semibold', sampleSize: '16px', bold: true },
  { name: 'default-large-bold', sampleSize: '16px', bold: true },
  { name: 'default-dialog-button', sampleSize: '15px', bold: true },
  { name: 'default-listbox', sampleSize: '14px' },
  { name: 'default-dropdown', sampleSize: '14px' },
  { name: 'default-game', sampleSize: '14px' },
  { name: 'heading-1', sampleSize: '18px', bold: true },
  { name: 'heading-2', sampleSize: '15px', bold: true },
  { name: 'heading-3', sampleSize: '14px', bold: true },
  { name: 'count-font', sampleSize: '13px', bold: true },
  { name: 'compi', sampleSize: '15px' },
  { name: 'var', sampleSize: '13px' },
  { name: 'scenario-message-dialog', sampleSize: '15px' },
];

export const FACTORIO_UI_COLORS: readonly { label: string; rgb: string; hex: string }[] = [
  { label: 'Title Cream', rgb: '255, 230, 192', hex: '#ffe6c0' },
  { label: 'Accent Amber', rgb: '255, 159, 28', hex: '#ff9f1c' },
  { label: 'Body White', rgb: '255, 255, 255', hex: '#ffffff' },
  { label: 'Muted Gray', rgb: '176, 176, 176', hex: '#b0b0b0' },
  { label: 'Status Green', rgb: '120, 224, 120', hex: '#78e078' },
  { label: 'Alert Red', rgb: '255, 110, 110', hex: '#ff6e6e' },
  { label: 'Signal Cyan', rgb: '110, 224, 224', hex: '#6ee0e0' },
  { label: 'Dark Ink', rgb: '26, 22, 16', hex: '#1a1610' },
];

export const ENUM_SUGGESTIONS_BY_ATTR: Readonly<Record<string, readonly string[]>> = {
  direction: ['horizontal', 'vertical'],
  'elem-type': ELEM_TYPES,
  elem_type: ELEM_TYPES,
  'switch-state': ['left', 'none', 'right'],
  switch_state: ['left', 'none', 'right'],
  horizontal_align: ['left', 'center', 'right'],
  'horizontal-align': ['left', 'center', 'right'],
  vertical_align: ['top', 'center', 'bottom'],
  'vertical-align': ['top', 'center', 'bottom'],
  horizontal_scroll_policy: ['auto', 'always', 'never', 'auto-and-reserve-space'],
  vertical_scroll_policy: ['auto', 'always', 'never', 'auto-and-reserve-space'],
};

const COLOR_ATTR_NAMES = new Set([
  'font_color',
  'font-color',
  'hovered_font_color',
  'hovered-font-color',
  'clicked_font_color',
  'clicked-font-color',
  'disabled_font_color',
  'disabled-font-color',
  'color',
  'rich_text_setting',
]);

export interface StyleDefAtCursor {
  styleType: string | null;
  parentValue: string | null;
  parentValueStart: number | null;
  parentValueEnd: number | null;
  fontValue: string | null;
  fontValueStart: number | null;
  fontValueEnd: number | null;
  colorAttrName: string;
  colorValue: string | null;
  colorValueStart: number | null;
  colorValueEnd: number | null;
  tagStart: number;
  tagEnd: number;
  selfClosing: boolean;
  line: number;
}

export interface EnumPropAtCursor {
  attrName: string;
  currentValue: string;
  options: readonly string[];
  valueStart: number;
  valueEnd: number;
}

export interface ExtraSpriteAttrAtCursor {
  attrName: string;
  currentValue: string;
  valueStart: number;
  valueEnd: number;
}

export interface RichTextCursorContext {
  insertOffset: number;
}

/** Finds a `<fui-style ...>` tag containing the cursor so Style/Font/Color pickers can edit it. */
export function findStyleDefAtCursor(source: string, cursorOffset: number): StyleDefAtCursor | null {
  const pos = Math.max(0, Math.min(cursorOffset, source.length));
  const openStart = source.lastIndexOf('<fui-style', pos);
  if (openStart === -1) return null;
  const openEnd = source.indexOf('>', openStart);
  if (openEnd === -1 || pos > openEnd + 1) return null;

  const selfClosing = source[openEnd - 1] === '/';
  const bodyStart = openStart + '<fui-style'.length;
  const bodyEnd = selfClosing ? openEnd - 1 : openEnd;
  const attrs = parseOpeningTagAttrs(source, bodyStart, bodyEnd);

  const typeAttr = attrs.find((a) => a.name === 'type');
  const parentAttr = attrs.find((a) => a.name === 'parent');
  const fontAttr = attrs.find((a) => a.name === 'font');
  const colorAttr =
    attrs.find((a) => COLOR_ATTR_NAMES.has(a.name) && pos >= a.valueStart - a.name.length - 2 && pos <= a.valueEnd + 2) ??
    attrs.find((a) => COLOR_ATTR_NAMES.has(a.name));

  return {
    styleType: typeAttr?.value ?? null,
    parentValue: parentAttr?.value ?? null,
    parentValueStart: parentAttr?.valueStart ?? null,
    parentValueEnd: parentAttr?.valueEnd ?? null,
    fontValue: fontAttr?.value ?? null,
    fontValueStart: fontAttr?.valueStart ?? null,
    fontValueEnd: fontAttr?.valueEnd ?? null,
    colorAttrName: colorAttr?.name ?? 'font_color',
    colorValue: colorAttr?.value ?? null,
    colorValueStart: colorAttr?.valueStart ?? null,
    colorValueEnd: colorAttr?.valueEnd ?? null,
    tagStart: openStart,
    tagEnd: openEnd + 1,
    selfClosing,
    line: lineNumberAt(source, openStart),
  };
}

export function applyStyleDefProp(
  source: string,
  def: StyleDefAtCursor,
  attrName: string,
  valueStart: number | null,
  valueEnd: number | null,
  value: string,
): AttributeEditResult {
  if (valueStart !== null && valueEnd !== null) {
    return {
      from: valueStart,
      to: valueEnd,
      insert: value,
      nextCursor: valueStart + value.length,
      nextSource: source.slice(0, valueStart) + value + source.slice(valueEnd),
    };
  }
  const closeIdx = def.selfClosing ? source.lastIndexOf('/', def.tagEnd - 1) : def.tagEnd - 1;
  const before = source.slice(0, closeIdx);
  const after = source.slice(closeIdx);
  const needsSpace = before.length > 0 && !/\s$/.test(before);
  const trailingSpace = def.selfClosing && !/^\s/.test(after) ? ' ' : '';
  const inserted = `${needsSpace ? ' ' : ''}${attrName}="${value}"${trailingSpace}`;
  return {
    from: closeIdx,
    to: closeIdx,
    insert: inserted,
    nextCursor: before.length + inserted.length - (trailingSpace ? 2 : 1),
    nextSource: before + inserted + after,
  };
}

/** Detects if the cursor is inside a known enum attribute value (HTML, YAML, or Lua). */
export function findEnumPropAtCursor(source: string, cursorOffset: number, format: BlueprintFormat): EnumPropAtCursor | null {
  const pos = Math.max(0, Math.min(cursorOffset, source.length));
  const lineStart = source.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const lineEndRaw = source.indexOf('\n', pos);
  const lineEnd = lineEndRaw === -1 ? source.length : lineEndRaw;
  const lineText = source.slice(lineStart, lineEnd);
  const rel = pos - lineStart;

  if (format === 'html') {
    const re = /([a-zA-Z0-9_-]+)\s*=\s*(["'])([^"']*)\2/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(lineText)) !== null) {
      const mStart = m.index;
      const mEnd = m.index + m[0].length;
      if (rel < mStart || rel > mEnd) continue;
      const attrName = m[1]!.toLowerCase();
      const options = ENUM_SUGGESTIONS_BY_ATTR[attrName];
      if (!options) continue;
      const valIdx = m[0].indexOf(m[2]!) + 1;
      const valueStart = lineStart + mStart + valIdx;
      const valueEnd = valueStart + m[3]!.length;
      return { attrName, currentValue: m[3]!, options, valueStart, valueEnd };
    }
    return null;
  }

  if (format === 'yaml') {
    const m = /^(\s*(?:-\s+)?)([a-zA-Z0-9_-]+)\s*:\s*(['"]?)([^'"#\r\n]*?)\3\s*$/.exec(lineText);
    if (!m) return null;
    const attrName = m[2]!.toLowerCase();
    const options = attrName === 'type' ? ELEMENT_TYPES : ENUM_SUGGESTIONS_BY_ATTR[attrName];
    if (!options) return null;
    const valStr = m[4]!.trim();
    const valOffsetInLine = lineText.indexOf(m[4]!, m[1]!.length + m[2]!.length);
    if (valOffsetInLine < 0) return null;
    return {
      attrName,
      currentValue: valStr,
      options,
      valueStart: lineStart + valOffsetInLine,
      valueEnd: lineStart + valOffsetInLine + m[4]!.length,
    };
  }

  const luaMatch = /([a-zA-Z0-9_]+)\s*=\s*(["'])([^"']*)\2/.exec(lineText);
  if (!luaMatch) return null;
  const attrName = luaMatch[1]!.toLowerCase();
  const options = attrName === 'type' ? ELEMENT_TYPES : ENUM_SUGGESTIONS_BY_ATTR[attrName];
  if (!options) return null;
  const valIdx = luaMatch[0].indexOf(luaMatch[2]!) + 1;
  const valueStart = lineStart + luaMatch.index + valIdx;
  return {
    attrName,
    currentValue: luaMatch[3]!,
    options,
    valueStart,
    valueEnd: valueStart + luaMatch[3]!.length,
  };
}

/** Detects if the cursor is on hovered-sprite / clicked-sprite (so Sprite Selector edits that attr). */
export function findExtraSpriteAttrAtCursor(source: string, cursorOffset: number): ExtraSpriteAttrAtCursor | null {
  const pos = Math.max(0, Math.min(cursorOffset, source.length));
  const lineStart = source.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const lineEndRaw = source.indexOf('\n', pos);
  const lineEnd = lineEndRaw === -1 ? source.length : lineEndRaw;
  const lineText = source.slice(lineStart, lineEnd);
  const rel = pos - lineStart;

  const re = /(hovered[-_]sprite|clicked[-_]sprite)\s*[:=]\s*(["']?)([^"'\s,}\r\n]*)\2/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(lineText)) !== null) {
    if (rel < m.index || rel > m.index + m[0].length) continue;
    const valStr = m[3]!;
    const quoteIdx = m[2] ? m[0].indexOf(m[2]) + 1 : m[0].indexOf(valStr);
    const valueStart = lineStart + m.index + quoteIdx;
    return {
      attrName: m[1]!,
      currentValue: valStr,
      valueStart,
      valueEnd: valueStart + valStr.length,
    };
  }
  return null;
}

/** Detects if the cursor is inside a caption or tooltip value (for inserting rich-text [img=...]). */
export function findRichTextCursorContext(source: string, cursorOffset: number): RichTextCursorContext | null {
  const pos = Math.max(0, Math.min(cursorOffset, source.length));
  const lineStart = source.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const lineEndRaw = source.indexOf('\n', pos);
  const lineEnd = lineEndRaw === -1 ? source.length : lineEndRaw;
  const lineText = source.slice(lineStart, lineEnd);
  const rel = pos - lineStart;

  const re = /(caption|tooltip|left[-_]label[-_]caption|right[-_]label[-_]caption)\s*[:=]\s*(["'])([^"']*)\2/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(lineText)) !== null) {
    const valStart = m.index + m[0].indexOf(m[2]!) + 1;
    const valEnd = valStart + m[3]!.length;
    if (rel >= valStart && rel <= valEnd) {
      return { insertOffset: pos };
    }
  }
  return null;
}

export interface CursorInspection {
  selectedElement: SelectedElement | null;
  selectedStyleDef: StyleDefAtCursor | null;
  enumProp: EnumPropAtCursor | null;
  extraSpriteAttr: ExtraSpriteAttrAtCursor | null;
  richTextCtx: RichTextCursorContext | null;
}

export function inspectCursorContext(
  source: string,
  cursorOffset: number,
  format: BlueprintFormat,
): CursorInspection {
  return {
    selectedElement: findElementAtCursor(source, cursorOffset, format),
    selectedStyleDef: format === 'html' ? findStyleDefAtCursor(source, cursorOffset) : null,
    enumProp: findEnumPropAtCursor(source, cursorOffset, format),
    extraSpriteAttr: findExtraSpriteAttrAtCursor(source, cursorOffset),
    richTextCtx: findRichTextCursorContext(source, cursorOffset),
  };
}
