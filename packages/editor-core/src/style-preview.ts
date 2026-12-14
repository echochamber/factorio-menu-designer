// Renders compact live Factorio widget previews for Current vs Candidate style comparisons.
import {
  renderPreviewHtml,
  type BlueprintDocument,
  type ElementNode,
  type ElementType,
  type PackCatalog,
} from '@echochamber/factorio-menu-designer';
import type { SelectedElement } from './picker-utils.js';

/**
 * Style types whose visual chrome (9-slice graphics, typography, colors, tracks) is meaningfully visible
 * in an isolated swatch. Layout-only containers (flows, tables, scroll panes, empty spacers, raw image wrappers)
 * are excluded so the style picker never renders identical/blank preview boxes.
 */
export const MEANINGFUL_PREVIEW_STYLE_TYPES: ReadonlySet<string> = new Set([
  'button_style',
  'frame_style',
  'label_style',
  'tab_style',
  'progressbar_style',
  'textbox_style',
  'checkbox_style',
  'radiobutton_style',
  'switch_style',
  'dropdown_style',
  'list_box_style',
  'slider_style',
  'line_style',
]);

export function isStylePreviewMeaningful(styleType: string, status?: string): boolean {
  if (status === 'no-adapter') return false;
  return MEANINGFUL_PREVIEW_STYLE_TYPES.has(styleType);
}

function findNodeAtLine(nodes: readonly ElementNode[], type: ElementType, line: number): ElementNode | null {
  let exact: ElementNode | null = null;
  let nearest: ElementNode | null = null;
  let nearestDist = Infinity;
  const walk = (list: readonly ElementNode[]) => {
    for (const n of list) {
      if (n.type === type) {
        if (n.line === line) {
          exact = n;
          return;
        }
        const dist = Math.abs(n.line - line);
        if (dist <= 3 && (dist < nearestDist || (dist === nearestDist && n.line <= line))) {
          nearest = n;
          nearestDist = dist;
        }
      }
      if (n.children.length) walk(n.children);
      if (exact) return;
    }
  };
  walk(nodes);
  return exact ?? nearest;
}

function truncateLabel(text: string | undefined, fallback: string, max = 18): string {
  const clean = (text ?? '').trim();
  if (!clean) return fallback;
  return clean.length > max ? `${clean.slice(0, max - 1)}...` : clean;
}

function elementTypeFromStyleType(styleType: string): ElementType {
  switch (styleType) {
    case 'frame_style':
      return 'frame';
    case 'horizontal_flow_style':
    case 'vertical_flow_style':
    case 'flow_style':
      return 'flow';
    case 'table_style':
      return 'table';
    case 'scroll_pane_style':
      return 'scroll-pane';
    case 'tabbed_pane_style':
      return 'tabbed-pane';
    case 'tab_style':
      return 'tab';
    case 'label_style':
      return 'label';
    case 'button_style':
      return 'button';
    case 'image_style':
      return 'sprite';
    case 'progressbar_style':
      return 'progressbar';
    case 'textbox_style':
      return 'textfield';
    case 'checkbox_style':
      return 'checkbox';
    case 'radiobutton_style':
      return 'radiobutton';
    case 'switch_style':
      return 'switch';
    case 'dropdown_style':
      return 'drop-down';
    case 'list_box_style':
      return 'list-box';
    case 'slider_style':
      return 'slider';
    case 'line_style':
      return 'line';
    case 'empty_widget_style':
      return 'empty-widget';
    default:
      return 'button';
  }
}

export function buildPreviewNodeForStyle(
  sel: SelectedElement | null,
  doc: BlueprintDocument,
  styleName: string,
  styleType: string,
): ElementNode {
  const astNode = sel ? findNodeAtLine(doc.roots, sel.elementType, sel.line) : null;
  if (sel && astNode) {
    // Render the actual element (including its real children, sprites, and text) with the
    // candidate style applied so the preview matches what the user is editing.
    const styledNode: ElementNode = { ...astNode, style: styleName };
    if (astNode.type === 'tab') {
      return {
        type: 'tabbed-pane',
        selectedIndex: 1,
        children: [styledNode],
        line: 0,
      };
    }
    return styledNode;
  }

  const type: ElementType = sel ? sel.elementType : elementTypeFromStyleType(styleType);

  switch (type) {
    case 'button':
      return {
        type: 'button',
        style: styleName,
        caption: truncateLabel(astNode?.caption, 'Button'),
        enabled: astNode?.enabled,
        children: [],
        line: 0,
      };
    case 'sprite-button':
      return {
        type: 'sprite-button',
        style: styleName,
        sprite: astNode?.sprite ?? 'item/electronic-circuit',
        number: astNode?.number,
        enabled: astNode?.enabled,
        children: [],
        line: 0,
      };
    case 'choose-elem-button':
      return {
        type: 'choose-elem-button',
        style: styleName,
        elemType: astNode?.elemType ?? 'item',
        elemValue: astNode?.elemValue ?? 'iron-plate',
        enabled: astNode?.enabled,
        children: [],
        line: 0,
      };
    case 'label':
      return {
        type: 'label',
        style: styleName,
        caption: truncateLabel(astNode?.caption, 'Sample label'),
        children: [],
        line: 0,
      };
    case 'frame':
      return {
        type: 'frame',
        style: styleName,
        direction: astNode?.direction ?? 'vertical',
        caption: astNode?.caption ? truncateLabel(astNode.caption, 'Frame', 14) : undefined,
        children: [{ type: 'label', caption: 'Content', children: [], line: 0 }],
        line: 0,
      };
    case 'flow':
      return {
        type: 'flow',
        style: styleName,
        direction: sel?.direction ?? (styleType === 'vertical_flow_style' ? 'vertical' : 'horizontal'),
        children: [
          { type: 'label', caption: 'A', children: [], line: 0 },
          { type: 'label', caption: 'B', children: [], line: 0 },
        ],
        line: 0,
      };
    case 'table':
      return {
        type: 'table',
        style: styleName,
        columnCount: 2,
        children: [
          { type: 'label', caption: 'A', children: [], line: 0 },
          { type: 'label', caption: 'B', children: [], line: 0 },
        ],
        line: 0,
      };
    case 'scroll-pane':
      return {
        type: 'scroll-pane',
        style: styleName,
        direction: 'vertical',
        children: [{ type: 'label', caption: 'Scroll', children: [], line: 0 }],
        line: 0,
      };
    case 'tabbed-pane':
      return {
        type: 'tabbed-pane',
        style: styleName,
        selectedIndex: 1,
        children: [
          { type: 'tab', caption: 'Tab 1', children: [{ type: 'label', caption: 'Body', children: [], line: 0 }], line: 0 },
          { type: 'tab', caption: 'Tab 2', children: [], line: 0 },
        ],
        line: 0,
      };
    case 'tab':
      return {
        type: 'tabbed-pane',
        selectedIndex: 1,
        children: [
          { type: 'tab', style: styleName, caption: truncateLabel(astNode?.caption, 'Tab', 12), children: [], line: 0 },
        ],
        line: 0,
      };
    case 'progressbar':
      return {
        type: 'progressbar',
        style: styleName,
        value: astNode?.value ?? 0.72,
        children: [],
        line: 0,
      };
    case 'textfield':
      return {
        type: 'textfield',
        style: styleName,
        text: truncateLabel(astNode?.text, '1500', 12),
        children: [],
        line: 0,
      };
    case 'checkbox':
      return {
        type: 'checkbox',
        style: styleName,
        state: astNode?.state ?? true,
        caption: truncateLabel(astNode?.caption, 'Enabled', 12),
        children: [],
        line: 0,
      };
    case 'radiobutton':
      return {
        type: 'radiobutton',
        style: styleName,
        state: astNode?.state ?? true,
        caption: truncateLabel(astNode?.caption, 'Option', 12),
        children: [],
        line: 0,
      };
    case 'switch':
      return {
        type: 'switch',
        style: styleName,
        switchState: astNode?.switchState ?? 'left',
        leftLabelCaption: astNode?.leftLabelCaption ?? 'Off',
        rightLabelCaption: astNode?.rightLabelCaption ?? 'On',
        children: [],
        line: 0,
      };
    case 'drop-down':
      return {
        type: 'drop-down',
        style: styleName,
        items: astNode?.items?.length ? astNode.items : ['Normal', 'Rare'],
        selectedIndex: astNode?.selectedIndex ?? 1,
        children: [],
        line: 0,
      };
    case 'list-box':
      return {
        type: 'list-box',
        style: styleName,
        items: astNode?.items?.length ? astNode.items : ['Nauvis', 'Vulcanus', 'Fulgora'],
        selectedIndex: astNode?.selectedIndex ?? 1,
        children: [],
        line: 0,
      };
    case 'slider':
      return {
        type: 'slider',
        style: styleName,
        minimumValue: astNode?.minimumValue ?? 0,
        maximumValue: astNode?.maximumValue ?? 100,
        value: astNode?.value ?? 65,
        children: [],
        line: 0,
      };
    case 'sprite':
      return {
        type: 'sprite',
        style: styleName,
        sprite: astNode?.sprite ?? 'item/electronic-circuit',
        children: [],
        line: 0,
      };
    case 'line':
      return {
        type: 'line',
        style: styleName,
        direction: astNode?.direction ?? 'horizontal',
        children: [],
        line: 0,
      };
    case 'empty-widget':
      return {
        type: 'empty-widget',
        style: styleName,
        children: [],
        line: 0,
      };
  }
}

export function cloneDocWithNodePatch(
  doc: BlueprintDocument,
  sel: SelectedElement | null,
  patch: { style?: string; sprite?: string },
): BlueprintDocument | null {
  if (!sel) return null;
  const target = findNodeAtLine(doc.roots, sel.elementType, sel.line);
  if (!target) return null;

  const cloneNodes = (list: readonly ElementNode[]): ElementNode[] =>
    list.map((n) => {
      const nextChildren = n.children.length ? cloneNodes(n.children) : n.children;
      if (n === target) {
        return {
          ...n,
          ...(patch.style !== undefined ? { style: patch.style } : {}),
          ...(patch.sprite !== undefined ? { sprite: patch.sprite } : {}),
          children: nextChildren,
        };
      }
      return nextChildren === n.children ? n : { ...n, children: nextChildren };
    });

  return {
    ...doc,
    roots: cloneNodes(doc.roots),
  };
}

export function collectSpritesInDoc(doc: BlueprintDocument): string[] {
  const seen = new Set<string>();
  const walk = (list: readonly ElementNode[]) => {
    for (const n of list) {
      if (n.sprite && n.sprite.trim()) seen.add(n.sprite.trim());
      if (n.children.length) walk(n.children);
    }
  };
  walk(doc.roots);
  return [...seen];
}

export function renderStyleSwatchHtml(
  sel: SelectedElement | null,
  doc: BlueprintDocument,
  styleName: string,
  styleType: string,
  catalog?: PackCatalog,
): string {
  const node = buildPreviewNodeForStyle(sel, doc, styleName, styleType);
  return renderPreviewHtml(
    { styles: doc.styles, roots: [node], diagnostics: [] },
    catalog,
  ).html;
}
