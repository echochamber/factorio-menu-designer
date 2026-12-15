// Shared Lua literal, identifier key, and table serialization helpers for emit-lua and formats.

export const LUA_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

export function luaString(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

export function luaKey(key: string): string {
  return LUA_IDENT.test(key) ? key : `[${luaString(key)}]`;
}

export function luaRefKey(name: string): string {
  return LUA_IDENT.test(name) ? `.${name}` : `[${luaString(name)}]`;
}

export function luaValue(val: unknown, indent = 0): string {
  if (val === null || val === undefined) return 'nil';
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  if (typeof val === 'string') return luaString(val);
  if (Array.isArray(val)) {
    const simple = val.every((x) => typeof x === 'number' || typeof x === 'string' || typeof x === 'boolean');
    if (simple && val.length <= 6) {
      return `{ ${val.map((x) => luaValue(x, 0)).join(', ')} }`;
    }
    const pad = '  '.repeat(indent + 1);
    const endPad = '  '.repeat(indent);
    return `{\n${val.map((x) => `${pad}${luaValue(x, indent + 1)}`).join(',\n')}\n${endPad}}`;
  }
  if (typeof val === 'object') {
    const entries = Object.entries(val as Record<string, unknown>).filter(([, v]) => v !== undefined);
    if (!entries.length) return '{}';
    const simple = entries.every(([, v]) => typeof v !== 'object' || v === null);
    if (simple && entries.length <= 4) {
      return `{ ${entries.map(([k, v]) => `${luaKey(k)} = ${luaValue(v, 0)}`).join(', ')} }`;
    }
    const pad = '  '.repeat(indent + 1);
    const endPad = '  '.repeat(indent);
    return `{\n${entries.map(([k, v]) => `${pad}${luaKey(k)} = ${luaValue(v, indent + 1)}`).join(',\n')}\n${endPad}}`;
  }
  return luaString(String(val));
}
