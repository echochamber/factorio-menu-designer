// Deterministic formatters for Blueprint Markup (*.fui.html) and Lua, plus read-only Lua syntax highlighting.

type MarkupToken =
  | { kind: 'comment'; raw: string }
  | { kind: 'open'; tag: string; attrs: string; selfClosing: boolean }
  | { kind: 'close'; tag: string }
  | { kind: 'text'; raw: string };

function normalizeAttrs(rawBody: string): string {
  const parts: string[] = [];
  let i = 0;
  const len = rawBody.length;
  while (i < len) {
    while (i < len && /\s/.test(rawBody[i]!)) i++;
    if (i >= len) break;
    const start = i;
    while (i < len && !/[\s=]/.test(rawBody[i]!)) i++;
    const name = rawBody.slice(start, i);
    while (i < len && /\s/.test(rawBody[i]!)) i++;
    if (i < len && rawBody[i] === '=') {
      i++;
      while (i < len && /\s/.test(rawBody[i]!)) i++;
      if (i < len && (rawBody[i] === '"' || rawBody[i] === "'")) {
        const quote = rawBody[i]!;
        const vStart = i;
        i++;
        while (i < len && rawBody[i] !== quote) i++;
        if (i < len) i++;
        parts.push(`${name}=${rawBody.slice(vStart, i)}`);
      } else {
        const vStart = i;
        while (i < len && !/\s/.test(rawBody[i]!)) i++;
        parts.push(`${name}=${rawBody.slice(vStart, i)}`);
      }
    } else if (name) {
      parts.push(name);
    }
  }
  return parts.join(' ');
}

function tokenizeMarkup(source: string): MarkupToken[] {
  const tokens: MarkupToken[] = [];
  let i = 0;
  while (i < source.length) {
    const lt = source.indexOf('<', i);
    if (lt === -1) {
      const rest = source.slice(i);
      if (rest) tokens.push({ kind: 'text', raw: rest });
      break;
    }
    if (lt > i) {
      tokens.push({ kind: 'text', raw: source.slice(i, lt) });
    }
    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      const stop = end === -1 ? source.length : end + 3;
      tokens.push({ kind: 'comment', raw: source.slice(lt, stop).trim() });
      i = stop;
      continue;
    }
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
    if (gt === -1) {
      tokens.push({ kind: 'text', raw: source.slice(lt) });
      break;
    }
    const inner = source.slice(lt + 1, gt).trim();
    if (inner.startsWith('/')) {
      tokens.push({ kind: 'close', tag: inner.slice(1).trim() });
    } else {
      const selfClosing = inner.endsWith('/');
      const body = selfClosing ? inner.slice(0, -1).trim() : inner;
      const m = /^([a-zA-Z][\w-]*)(.*)$/s.exec(body);
      if (m) {
        tokens.push({
          kind: 'open',
          tag: m[1]!,
          attrs: normalizeAttrs(m[2] ?? ''),
          selfClosing,
        });
      } else {
        tokens.push({ kind: 'text', raw: source.slice(lt, gt + 1) });
      }
    }
    i = gt + 1;
  }
  return tokens;
}

function formatOpenTag(tok: Extract<MarkupToken, { kind: 'open' }>): string {
  const attrs = tok.attrs ? ` ${tok.attrs}` : '';
  return tok.selfClosing ? `<${tok.tag}${attrs} />` : `<${tok.tag}${attrs}>`;
}

/** Formats *.fui.html blueprint markup with consistent 2-space indentation and inline text leaves. */
export function formatMarkup(source: string): string {
  const tokens = tokenizeMarkup(source);
  const lines: string[] = [];
  let depth = 0;
  let lastTopTag: string | null = null;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (tok.kind === 'text') {
      const trimmed = tok.raw.trim();
      if (!trimmed) {
        // Preserve a single intentional blank line between sibling blocks.
        if (/\n\s*\n/.test(tok.raw) && lines.length > 0 && lines[lines.length - 1] !== '') {
          lines.push('');
        }
        continue;
      }
      lines.push(`${'  '.repeat(depth)}${trimmed}`);
      continue;
    }

    if (tok.kind === 'comment') {
      lines.push(`${'  '.repeat(depth)}${tok.raw}`);
      continue;
    }

    if (tok.kind === 'close') {
      depth = Math.max(0, depth - 1);
      if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
      lines.push(`${'  '.repeat(depth)}</${tok.tag}>`);
      continue;
    }

    // Add a clean blank line between top-level <fui-style> declarations and the first root element.
    if (
      depth === 0 &&
      lastTopTag === 'fui-style' &&
      tok.tag !== 'fui-style' &&
      lines.length > 0 &&
      lines[lines.length - 1] !== ''
    ) {
      lines.push('');
    }
    if (depth === 0) lastTopTag = tok.tag;

    if (tok.selfClosing) {
      lines.push(`${'  '.repeat(depth)}${formatOpenTag(tok)}`);
      continue;
    }

    // Inline empty element: <fui-label></fui-label>.
    const next = tokens[i + 1];
    if (next?.kind === 'close' && next.tag === tok.tag) {
      lines.push(`${'  '.repeat(depth)}${formatOpenTag(tok)}</${tok.tag}>`);
      i += 1;
      continue;
    }

    // Inline short text leaf: <fui-button style="...">Accept</fui-button>.
    const afterNext = tokens[i + 2];
    if (next?.kind === 'text' && afterNext?.kind === 'close' && afterNext.tag === tok.tag) {
      const innerText = next.raw.trim();
      if (!innerText.includes('\n')) {
        lines.push(`${'  '.repeat(depth)}${formatOpenTag(tok)}${innerText}</${tok.tag}>`);
        i += 2;
        continue;
      }
    }

    lines.push(`${'  '.repeat(depth)}${formatOpenTag(tok)}`);
    depth += 1;
  }

  while (lines.length > 0 && lines[0] === '') lines.shift();
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

/** Strips Lua strings and comments from a single line for indentation analysis, tracking multiline brackets. */
function stripLuaLineForIndent(line: string, inLongComment: boolean): { code: string; inLongComment: boolean } {
  let out = '';
  let i = 0;
  let longComment = inLongComment;

  while (i < line.length) {
    if (longComment) {
      const end = line.indexOf(']]', i);
      if (end === -1) return { code: out, inLongComment: true };
      longComment = false;
      i = end + 2;
      continue;
    }
    if (line.startsWith('--[[', i)) {
      longComment = true;
      i += 4;
      continue;
    }
    if (line.startsWith('--', i)) {
      break;
    }
    const ch = line[i]!;
    if (ch === '"' || ch === "'") {
      out += ' ';
      i++;
      while (i < line.length) {
        if (line[i] === '\\') {
          i += 2;
          continue;
        }
        if (line[i] === ch) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (line.startsWith('[[', i)) {
      const end = line.indexOf(']]', i + 2);
      if (end === -1) return { code: out, inLongComment: true };
      out += ' ';
      i = end + 2;
      continue;
    }
    out += ch;
    i++;
  }
  return { code: out, inLongComment: longComment };
}

/** Formats Factorio Lua scripts with clean 2-space block and table indentation. */
export function formatLua(source: string): string {
  const rawLines = source.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let depth = 0;
  let inLongComment = false;
  let prevBlank = false;

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (out.length > 0 && !prevBlank) {
        out.push('');
        prevBlank = true;
      }
      continue;
    }
    prevBlank = false;

    const wasLongComment = inLongComment;
    const stripped = stripLuaLineForIndent(trimmed, inLongComment);
    inLongComment = stripped.inLongComment;

    if (wasLongComment) {
      out.push(rawLine.trimEnd());
      continue;
    }

    const code = stripped.code.trim();
    const isElseOrElseif = /^(else\b|elseif\b)/.test(code);
    const leadingCloseMatch = /^(?:(?:end|until)\b|\})/.exec(code);
    const leadingClosers = isElseOrElseif
      ? 1
      : leadingCloseMatch
        ? (code.match(/^(?:end\b|until\b|\}|\s|,|;|\))+/g)?.[0].match(/\b(?:end|until)\b|\}/g)?.length ?? 0)
        : 0;

    const lineDepth = Math.max(0, depth - leadingClosers);
    out.push(`${'  '.repeat(lineDepth)}${trimmed}`);

    // Compute net block/brace delta across the whole line.
    const tokens = code.match(/\b(?:function|then|do|repeat|end|until|elseif)\b|[{}]/g) ?? [];
    let opens = 0;
    let closes = 0;
    for (const t of tokens) {
      if (t === 'elseif') {
        // `elseif ... then` does not increase net depth (its matching `then` pairs with it).
        closes += 1;
      } else if (t === 'function' || t === 'then' || t === 'do' || t === 'repeat' || t === '{') {
        opens += 1;
      } else if (t === 'end' || t === 'until' || t === '}') {
        closes += 1;
      }
    }
    depth = Math.max(0, depth + opens - closes);
  }

  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out.length ? `${out.join('\n')}\n` : '';
}

const LUA_KEYWORDS = new Set([
  'and', 'break', 'do', 'else', 'elseif', 'end', 'false', 'for', 'function',
  'goto', 'if', 'in', 'local', 'nil', 'not', 'or', 'repeat', 'return',
  'then', 'true', 'until', 'while',
]);

const LUA_GLOBALS = new Set([
  'M', 'refs', 'ui', 'parent', 'data', 'defines', 'script', 'storage', 'global', 'game', 'math', 'table', 'string', 'pairs', 'ipairs', 'tostring', 'tonumber', 'print',
]);

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Lightweight safe HTML syntax highlighter for read-only generated control.lua / data.lua output. */
export function highlightLuaToHtml(source: string): string {
  let out = '';
  let i = 0;
  const len = source.length;

  while (i < len) {
    // Line comment.
    if (source[i] === '-' && source[i + 1] === '-') {
      const nl = source.indexOf('\n', i);
      const end = nl === -1 ? len : nl;
      out += `<span class="tok-comment">${escapeHtml(source.slice(i, end))}</span>`;
      i = end;
      continue;
    }
    // Quoted string.
    if (source[i] === '"' || source[i] === "'") {
      const q = source[i]!;
      let j = i + 1;
      while (j < len) {
        if (source[j] === '\\') {
          j += 2;
          continue;
        }
        if (source[j] === q) {
          j++;
          break;
        }
        if (source[j] === '\n') break;
        j++;
      }
      out += `<span class="tok-string">${escapeHtml(source.slice(i, j))}</span>`;
      i = j;
      continue;
    }
    // Number.
    if (/[0-9]/.test(source[i]!) && (i === 0 || !/[a-zA-Z0-9_]/.test(source[i - 1]!))) {
      const m = /^(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(source.slice(i));
      if (m) {
        out += `<span class="tok-number">${m[0]}</span>`;
        i += m[0].length;
        continue;
      }
    }
    // Identifier / keyword.
    if (/[a-zA-Z_]/.test(source[i]!)) {
      let j = i + 1;
      while (j < len && /[a-zA-Z0-9_]/.test(source[j]!)) j++;
      const word = source.slice(i, j);
      if (LUA_KEYWORDS.has(word)) {
        out += `<span class="tok-keyword">${word}</span>`;
      } else if (LUA_GLOBALS.has(word)) {
        out += `<span class="tok-builtin">${word}</span>`;
      } else {
        out += escapeHtml(word);
      }
      i = j;
      continue;
    }
    out += escapeHtml(source[i]!);
    i++;
  }
  return out;
}
