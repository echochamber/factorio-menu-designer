// Constrained Factorio GUI element types, style definitions, diagnostics, and pack catalog interfaces.

export const ELEMENT_TYPES = [
  'frame',
  'flow',
  'table',
  'scroll-pane',
  'tabbed-pane',
  'tab',
  'label',
  'button',
  'sprite-button',
  'choose-elem-button',
  'sprite',
  'progressbar',
  'textfield',
  'checkbox',
  'radiobutton',
  'switch',
  'drop-down',
  'list-box',
  'slider',
  'line',
  'empty-widget',
] as const;

export const ELEM_TYPES = [
  'item',
  'tile',
  'entity',
  'signal',
  'fluid',
  'recipe',
  'decorative',
  'item-group',
  'achievement',
  'equipment',
  'technology',
  'space-location',
  'asteroid-chunk',
  'quality',
] as const;

export type ElemType = (typeof ELEM_TYPES)[number];
export type SwitchState = 'left' | 'none' | 'right';

export type ElementType = (typeof ELEMENT_TYPES)[number];

export const CONTAINER_TYPES: ReadonlySet<ElementType> = new Set([
  'frame',
  'flow',
  'table',
  'scroll-pane',
  'tabbed-pane',
  'tab',
]);

export const TEXT_CAPTION_TYPES: ReadonlySet<ElementType> = new Set([
  'label',
  'button',
  'checkbox',
  'radiobutton',
  'tab',
]);

export const DEFAULT_STYLE_BY_TYPE: Record<ElementType, string> = {
  frame: 'frame',
  flow: 'flow',
  table: 'table',
  'scroll-pane': 'scroll_pane',
  'tabbed-pane': 'tabbed_pane',
  tab: 'tab',
  label: 'label',
  button: 'button',
  'sprite-button': 'slot_button',
  'choose-elem-button': 'slot_button',
  sprite: 'image',
  progressbar: 'progressbar',
  textfield: 'textbox',
  checkbox: 'checkbox',
  radiobutton: 'radiobutton',
  switch: 'switch',
  'drop-down': 'dropdown',
  'list-box': 'list_box',
  slider: 'slider',
  line: 'line',
  'empty-widget': 'empty_widget',
};

export const STYLE_TYPE_FOR_ELEMENT: Record<ElementType, string> = {
  frame: 'frame_style',
  flow: 'flow_style',
  table: 'table_style',
  'scroll-pane': 'scroll_pane_style',
  'tabbed-pane': 'tabbed_pane_style',
  tab: 'tab_style',
  label: 'label_style',
  button: 'button_style',
  'sprite-button': 'button_style',
  'choose-elem-button': 'button_style',
  sprite: 'image_style',
  progressbar: 'progressbar_style',
  textfield: 'textbox_style',
  checkbox: 'checkbox_style',
  radiobutton: 'radiobutton_style',
  switch: 'switch_style',
  'drop-down': 'dropdown_style',
  'list-box': 'list_box_style',
  slider: 'slider_style',
  line: 'line_style',
  'empty-widget': 'empty_widget_style',
};

export interface Diagnostic {
  severity: 'error' | 'warning';
  message: string;
  line: number;
}

export interface CustomStyleDef {
  name: string;
  type: string;
  parent?: string;
  properties: Record<string, unknown>;
  line: number;
}

export interface ElementNode {
  type: ElementType;
  name?: string;
  style?: string;
  direction?: 'horizontal' | 'vertical';
  caption?: string;
  tooltip?: string;
  sprite?: string;
  hoveredSprite?: string;
  clickedSprite?: string;
  number?: number;
  columnCount?: number;
  value?: number;
  text?: string;
  state?: boolean;
  items?: string[];
  selectedIndex?: number;
  minimumValue?: number;
  maximumValue?: number;
  valueStep?: number;
  elemType?: ElemType;
  elemValue?: string;
  switchState?: SwitchState;
  allowNoneState?: boolean;
  leftLabelCaption?: string;
  rightLabelCaption?: string;
  leftLabelTooltip?: string;
  rightLabelTooltip?: string;
  enabled?: boolean;
  visible?: boolean;
  ignoredByInteraction?: boolean;
  tags?: Record<string, unknown>;
  previewState?: string;
  children: ElementNode[];
  line: number;
}

export interface BlueprintDocument {
  styles: CustomStyleDef[];
  roots: ElementNode[];
  diagnostics: Diagnostic[];
}

export interface PackCatalog {
  icons: Record<string, { class: string; file?: string; w: number; h: number }>;
  styles?: Record<string, { type: string; status: string }>;
}

export function defaultStyleForElement(node: Pick<ElementNode, 'type' | 'direction'>): string {
  if (node.type === 'flow') {
    if (node.direction === 'horizontal') return 'horizontal_flow';
    if (node.direction === 'vertical') return 'vertical_flow';
    return 'horizontal_flow';
  }
  return DEFAULT_STYLE_BY_TYPE[node.type];
}

export function isStyleTypeCompatible(elementType: ElementType, styleType: string): boolean {
  if (elementType === 'flow') {
    return styleType === 'flow_style' || styleType === 'horizontal_flow_style' || styleType === 'vertical_flow_style';
  }
  return STYLE_TYPE_FOR_ELEMENT[elementType] === styleType;
}
