// Generates Factorio control.lua LuaGuiElement builders and data.lua gui-style definitions.
import { type BlueprintDocument, type ElementNode } from './types.js';

export interface EmitControlLuaOptions {
  fnName?: string;
  format?: 'vanilla' | 'flib';
}

const LUA_IDENT = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

function luaString(value: string): string {
  const escaped = value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

function luaKey(key: string): string {
  return LUA_IDENT.test(key) ? key : `[${luaString(key)}]`;
}

function luaRefKey(name: string): string {
  return LUA_IDENT.test(name) ? `.${name}` : `[${luaString(name)}]`;
}

function luaValue(val: unknown, indent = 0): string {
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

function buildAddSpec(node: ElementNode): Array<[string, unknown]> {
  const fields: Array<[string, unknown]> = [['type', node.type]];
  if (node.name !== undefined) fields.push(['name', node.name]);
  if (node.style !== undefined) fields.push(['style', node.style]);
  if (node.direction !== undefined && (node.type === 'frame' || node.type === 'flow' || node.type === 'scroll-pane' || node.type === 'line')) {
    fields.push(['direction', node.direction]);
  }
  if (node.caption !== undefined) fields.push(['caption', node.caption]);
  if (node.tooltip !== undefined) fields.push(['tooltip', node.tooltip]);
  if (node.sprite !== undefined) fields.push(['sprite', node.sprite]);
  if (node.hoveredSprite !== undefined) fields.push(['hovered_sprite', node.hoveredSprite]);
  if (node.clickedSprite !== undefined) fields.push(['clicked_sprite', node.clickedSprite]);
  if (node.number !== undefined) fields.push(['number', node.number]);
  if (node.type === 'table') fields.push(['column_count', Math.max(1, Math.round(node.columnCount ?? 1))]);
  if (node.value !== undefined) fields.push(['value', node.value]);
  if (node.text !== undefined) fields.push(['text', node.text]);
  if (node.state !== undefined) fields.push(['state', node.state]);
  if (node.items !== undefined) fields.push(['items', node.items]);
  if (node.selectedIndex !== undefined) fields.push(['selected_index', node.selectedIndex]);
  if (node.minimumValue !== undefined) fields.push(['minimum_value', node.minimumValue]);
  if (node.maximumValue !== undefined) fields.push(['maximum_value', node.maximumValue]);
  if (node.valueStep !== undefined) fields.push(['value_step', node.valueStep]);
  if (node.type === 'choose-elem-button') {
    const elemType = node.elemType ?? 'item';
    fields.push(['elem_type', elemType]);
    if (node.elemValue !== undefined) fields.push([elemType, node.elemValue]);
  }
  if (node.switchState !== undefined) fields.push(['switch_state', node.switchState]);
  if (node.allowNoneState !== undefined) fields.push(['allow_none_state', node.allowNoneState]);
  if (node.leftLabelCaption !== undefined) fields.push(['left_label_caption', node.leftLabelCaption]);
  if (node.rightLabelCaption !== undefined) fields.push(['right_label_caption', node.rightLabelCaption]);
  if (node.leftLabelTooltip !== undefined) fields.push(['left_label_tooltip', node.leftLabelTooltip]);
  if (node.rightLabelTooltip !== undefined) fields.push(['right_label_tooltip', node.rightLabelTooltip]);
  if (node.tags !== undefined) fields.push(['tags', node.tags]);
  return fields;
}

function buildFlibSpec(node: ElementNode, indentLevel: number): string {
  const fields = buildAddSpec(node);
  const pad = '  '.repeat(indentLevel + 1);
  const endPad = '  '.repeat(indentLevel);
  const lines: string[] = ['{'];
  for (const [k, v] of fields) {
    lines.push(`${pad}${luaKey(k)} = ${luaValue(v, indentLevel + 1)},`);
  }
  if (node.enabled === false) lines.push(`${pad}enabled = false,`);
  if (node.visible === false) lines.push(`${pad}visible = false,`);
  if (node.ignoredByInteraction === true) lines.push(`${pad}ignored_by_interaction = true,`);
  if (node.type === 'tabbed-pane') {
    const tabEntries = node.children.filter((c) => c.type === 'tab');
    if (tabEntries.length) {
      lines.push(`${pad}tabs = {`);
      const tPad = '  '.repeat(indentLevel + 2);
      for (const tab of tabEntries) {
        const tabSpec = buildFlibSpec({ ...tab, children: [] }, indentLevel + 3);
        const contentNode: ElementNode =
          tab.children.length === 1
            ? tab.children[0]!
            : { type: 'flow', direction: 'vertical', children: tab.children, line: 0 };
        const contentSpec = buildFlibSpec(contentNode, indentLevel + 3);
        lines.push(`${tPad}{`);
        lines.push(`${tPad}  tab = ${tabSpec},`);
        lines.push(`${tPad}  content = ${contentSpec},`);
        lines.push(`${tPad}},`);
      }
      lines.push(`${pad}},`);
    }
  } else if (node.children.length) {
    lines.push(`${pad}children = {`);
    const cPad = '  '.repeat(indentLevel + 2);
    for (const child of node.children) {
      lines.push(`${cPad}${buildFlibSpec(child, indentLevel + 2)},`);
    }
    lines.push(`${pad}},`);
  }
  lines.push(`${endPad}}`);
  return lines.join('\n');
}

function formatAddCall(parentVar: string, fields: Array<[string, unknown]>, indentLevel: number): string {
  const singleLine = `${parentVar}.add{ ${fields.map(([k, v]) => `${k} = ${luaValue(v, 0)}`).join(', ')} }`;
  if (singleLine.length <= 100 && !singleLine.includes('\n')) return singleLine;
  const pad = '  '.repeat(indentLevel + 1);
  const endPad = '  '.repeat(indentLevel);
  const body = fields.map(([k, v]) => `${pad}${k} = ${luaValue(v, indentLevel + 1)},`).join('\n');
  return `${parentVar}.add{\n${body}\n${endPad}}`;
}

/** Emits a control.lua builder function creating the element tree with `parent.add{}` and returning `refs`. */
export function emitControlLua(doc: BlueprintDocument, opts: EmitControlLuaOptions = {}): string {
  const fnName = opts.fnName && LUA_IDENT.test(opts.fnName) ? opts.fnName : 'build';
  if (opts.format === 'flib') {
    const lines: string[] = [
      '-- Generated by @echochamber/factorio-menu-designer (flib_gui)',
      'local flib_gui = require("__flib__.gui")',
      'local M = {}',
      '',
      `function M.${fnName}(parent)`,
    ];
    if (doc.roots.length === 0) {
      lines.push('  return { refs = {} }', 'end', '', 'return M', '');
      return lines.join('\n');
    }
    if (doc.roots.length === 1) {
      lines.push(`  local refs, root = flib_gui.add(parent, ${buildFlibSpec(doc.roots[0]!, 1)})`);
      lines.push('  return { root = root, refs = refs }');
    } else {
      lines.push('  local refs, roots = {}, {}');
      for (const root of doc.roots) {
        lines.push(`  local r, el = flib_gui.add(parent, ${buildFlibSpec(root, 1)})`);
        lines.push('  for k, v in pairs(r) do refs[k] = v end');
        lines.push('  roots[#roots + 1] = el');
      }
      lines.push('  return { roots = roots, refs = refs }');
    }
    lines.push('end', '', 'return M', '');
    return lines.join('\n');
  }

  const lines: string[] = [
    '-- Generated by @echochamber/factorio-menu-designer',
    'local M = {}',
    '',
    `function M.${fnName}(parent)`,
    '  local refs = {}',
  ];

  let counter = 0;
  const nextVar = (prefix: string) => {
    counter++;
    const safe = prefix.replace(/[^a-zA-Z0-9_]/g, '_');
    return `${safe}_${counter}`;
  };

  const emitPostProps = (node: ElementNode, varName: string) => {
    if (node.name) lines.push(`  refs${luaRefKey(node.name)} = ${varName}`);
    if (node.enabled === false) lines.push(`  ${varName}.enabled = false`);
    if (node.visible === false) lines.push(`  ${varName}.visible = false`);
    if (node.ignoredByInteraction === true) lines.push(`  ${varName}.ignored_by_interaction = true`);
  };

  const needsVar = (node: ElementNode) =>
    Boolean(node.name) ||
    node.children.length > 0 ||
    node.type === 'tabbed-pane' ||
    node.enabled === false ||
    node.visible === false ||
    node.ignoredByInteraction === true;

  const emitNode = (node: ElementNode, parentVar: string, forceVar = false): string | null => {
    const addExpr = formatAddCall(parentVar, buildAddSpec(node), 1);
    if (!forceVar && !needsVar(node)) {
      lines.push(`  ${addExpr}`);
      return null;
    }

    const varName = nextVar(node.name ?? node.type);
    lines.push(`  local ${varName} = ${addExpr}`);
    emitPostProps(node, varName);

    if (node.type === 'tabbed-pane') {
      for (const child of node.children) {
        if (child.type !== 'tab') continue;
        const tabVar = nextVar(child.name ?? 'tab');
        lines.push(`  local ${tabVar} = ${formatAddCall(varName, buildAddSpec(child), 1)}`);
        emitPostProps(child, tabVar);

        let contentVar: string;
        if (child.children.length === 1) {
          contentVar = emitNode(child.children[0]!, varName, true)!;
        } else {
          contentVar = nextVar('tab_content');
          lines.push(`  local ${contentVar} = ${varName}.add{ type = "flow", direction = "vertical" }`);
          for (const grandChild of child.children) emitNode(grandChild, contentVar, false);
        }
        lines.push(`  ${varName}.add_tab(${tabVar}, ${contentVar})`);
      }
      return varName;
    }

    for (const child of node.children) emitNode(child, varName, false);
    return varName;
  };

  const rootVars: string[] = [];
  for (const root of doc.roots) {
    const v = emitNode(root, 'parent', true);
    if (v) rootVars.push(v);
  }

  if (rootVars.length === 1) {
    lines.push(`  return { root = ${rootVars[0]}, refs = refs }`);
  } else if (rootVars.length > 1) {
    lines.push(`  return { roots = { ${rootVars.join(', ')} }, refs = refs }`);
  } else {
    lines.push('  return { refs = refs }');
  }
  lines.push('end', '', 'return M', '');
  return lines.join('\n');
}

/** Emits data.lua style definitions for all `<fui-style>` tags in the blueprint. */
export function emitDataLua(doc: BlueprintDocument): string {
  const header = '-- Generated by @echochamber/factorio-menu-designer (for data.lua)';
  if (!doc.styles.length) {
    return `${header}\n-- No <fui-style> overrides defined.\n`;
  }
  const lines: string[] = [
    header,
    'local styles = data.raw["gui-style"].default',
    '',
  ];
  for (const s of doc.styles) {
    if (!s.name || !s.type) continue;
    const spec: Record<string, unknown> = {
      type: s.type,
      ...(s.parent ? { parent: s.parent } : {}),
      ...s.properties,
    };
    lines.push(`styles[${luaString(s.name)}] = ${luaValue(spec, 0)}`, '');
  }
  return lines.join('\n');
}
