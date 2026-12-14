// Validates a parsed BlueprintDocument against Factorio's gui-style schema and (when loaded) pack.json.
import { TYPE_PROPERTIES, isKnown, valueSchema } from './style-types.js';
import {
  type BlueprintDocument,
  type CustomStyleDef,
  type Diagnostic,
  type ElementNode,
  type PackCatalog,
  isStyleTypeCompatible,
} from './types.js';

const VALID_STYLE_TYPES = new Set(Object.keys(TYPE_PROPERTIES));

/** Validates custom styles, structural constraints, style names, and sprite references. */
export function validateBlueprint(doc: BlueprintDocument, catalog?: PackCatalog): Diagnostic[] {
  const out: Diagnostic[] = [];
  const customStyles = new Map<string, CustomStyleDef>();

  for (const s of doc.styles) {
    if (s.name) {
      if (customStyles.has(s.name)) {
        out.push({ severity: 'error', message: `Duplicate <fui-style> name "${s.name}"`, line: s.line });
      } else {
        customStyles.set(s.name, s);
      }
    }
    if (s.type && !VALID_STYLE_TYPES.has(s.type)) {
      out.push({ severity: 'error', message: `Unknown gui-style type "${s.type}" on "${s.name || 'unnamed'}"`, line: s.line });
      continue;
    }
    if (s.parent && catalog?.styles && !catalog.styles[s.parent] && !customStyles.has(s.parent)) {
      // Check against all declared custom style names in case a parent was declared after.
      const declaredLater = doc.styles.some((other) => other.name === s.parent);
      if (!declaredLater) {
        out.push({ severity: 'warning', message: `Parent style "${s.parent}" on "${s.name}" was not found in pack.json`, line: s.line });
      }
    }
    if (!s.type) continue;
    for (const [prop, val] of Object.entries(s.properties)) {
      if (!isKnown(s.type, prop)) {
        out.push({ severity: 'warning', message: `Unknown gui-style property "${prop}" for ${s.type}`, line: s.line });
        continue;
      }
      const parsed = valueSchema(prop).safeParse(val);
      if (!parsed.success) {
        const reason = parsed.error.issues[0]?.message ?? 'invalid value';
        out.push({ severity: 'error', message: `Invalid value for ${s.type}.${prop}: ${reason}`, line: s.line });
      }
    }
  }

  const seenNames = new Set<string>();

  const checkSprite = (sprite: string | undefined, attr: string, line: number) => {
    if (!sprite || !catalog) return;
    if (!catalog.icons[sprite]) {
      out.push({ severity: 'warning', message: `Sprite "${sprite}" (${attr}) was not found in pack.json`, line });
    }
  };

  const walk = (node: ElementNode) => {
    if (node.name) {
      if (seenNames.has(node.name)) {
        out.push({ severity: 'warning', message: `Duplicate element name "${node.name}" (later ref overwrites earlier ref)`, line: node.line });
      }
      seenNames.add(node.name);
    }

    if (node.type === 'table' && node.columnCount === undefined) {
      out.push({ severity: 'warning', message: '<fui-table> should specify column-count; defaulting to 1', line: node.line });
    }

    if (node.type === 'tabbed-pane') {
      for (const child of node.children) {
        if (child.type !== 'tab') {
          out.push({ severity: 'error', message: `<fui-tabbed-pane> children must be <fui-tab> (found <fui-${child.type}>)`, line: child.line });
        }
      }
    }

    if ((node.type === 'sprite' || node.type === 'sprite-button') && !node.sprite) {
      out.push({ severity: 'warning', message: `<fui-${node.type}> has no sprite attribute`, line: node.line });
    }

    if (node.type === 'choose-elem-button' && !node.elemType) {
      out.push({ severity: 'warning', message: '<fui-choose-elem-button> should specify elem-type; defaulting to "item"', line: node.line });
    }

    if (node.style) {
      const custom = customStyles.get(node.style);
      const packStyle = catalog?.styles?.[node.style];
      const resolvedType = custom?.type ?? packStyle?.type;
      if (catalog?.styles && !custom && !packStyle) {
        out.push({ severity: 'warning', message: `Style "${node.style}" was not found in pack.json`, line: node.line });
      } else if (resolvedType && !isStyleTypeCompatible(node.type, resolvedType)) {
        out.push({
          severity: 'warning',
          message: `Style "${node.style}" has type "${resolvedType}", which may not apply to <fui-${node.type}>`,
          line: node.line,
        });
      }
    }

    checkSprite(node.sprite, 'sprite', node.line);
    checkSprite(node.hoveredSprite, 'hovered-sprite', node.line);
    checkSprite(node.clickedSprite, 'clicked-sprite', node.line);

    for (const child of node.children) walk(child);
  };

  for (const root of doc.roots) walk(root);
  return out;
}
