// Offline-first Factorio 2.0 GUI API reference catalog with verified links to lua-api.factorio.com/latest/.
import { fuzzyScoreAny } from './picker-utils.js';

export type DocCategory = 'element' | 'style' | 'event' | 'property' | 'concept';

export interface DocField {
  name: string;
  desc: string;
}

export interface FactorioDocEntry {
  id: string;
  title: string;
  subtitle: string;
  category: DocCategory;
  summary: string;
  url: string;
  fields?: DocField[];
  example?: string;
  related?: string[];
  aliases?: string[];
}

const BASE = 'https://lua-api.factorio.com/latest';

export const FACTORIO_DOCS: readonly FactorioDocEntry[] = [
  // Elements
  {
    id: 'fui-frame',
    title: '<fui-frame>',
    subtitle: 'LuaGuiElement type = "frame"',
    category: 'element',
    summary: 'Window or recessed panel container with optional title bar and 9-slice Factorio chrome.',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'caption', desc: 'Adds a Factorio title bar header with a draggable grip.' },
      { name: 'direction', desc: '"vertical" (default) or "horizontal" child layout.' },
      { name: 'style', desc: 'frame (window), inside_shallow_frame, inside_deep_frame, subheader_frame.' },
      { name: 'name', desc: 'Registers the element in refs.<name> for Lua handlers.' },
    ],
    example: '<fui-frame name="win" direction="vertical" caption="Outpost">\n  <fui-frame style="inside_shallow_frame">...</fui-frame>\n</fui-frame>',
    related: ['frame_style', 'fui-flow', 'fui-empty-widget'],
    aliases: ['frame'],
  },
  {
    id: 'fui-flow',
    title: '<fui-flow>',
    subtitle: 'LuaGuiElement type = "flow"',
    category: 'element',
    summary: 'Invisible flex container that arranges children in a horizontal row or vertical stack.',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'direction', desc: '"horizontal" (default) or "vertical".' },
      { name: 'style', desc: 'horizontal_flow, vertical_flow, or custom flow_style with spacing/alignment.' },
    ],
    example: '<fui-flow direction="horizontal" style="horizontal_flow">...</fui-flow>',
    related: ['horizontal_flow_style', 'vertical_flow_style', 'flow_style'],
    aliases: ['flow'],
  },
  {
    id: 'fui-table',
    title: '<fui-table>',
    subtitle: 'LuaGuiElement type = "table"',
    category: 'element',
    summary: 'Fixed-column grid that lays children out left-to-right, wrapping every column-count items.',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'column-count', desc: 'Required integer number of columns (column_count in Lua).' },
      { name: 'style', desc: 'table or custom table_style with horizontal_spacing / vertical_spacing.' },
    ],
    example: '<fui-table name="grid" column-count="3">\n  <fui-label>A</fui-label><fui-label>B</fui-label><fui-label>C</fui-label>\n</fui-table>',
    related: ['table_style', 'fui-flow'],
    aliases: ['table'],
  },
  {
    id: 'fui-scroll-pane',
    title: '<fui-scroll-pane>',
    subtitle: 'LuaGuiElement type = "scroll-pane"',
    category: 'element',
    summary: 'Scrollable container for long lists or grids that exceed a fixed maximal_height.',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'direction', desc: '"vertical" or "horizontal" content flow.' },
      { name: 'style', desc: 'scroll_pane or custom scroll_pane_style.' },
    ],
    example: '<fui-scroll-pane name="list" style="scroll_pane">...</fui-scroll-pane>',
    related: ['scroll_pane_style', 'fui-frame'],
    aliases: ['scroll-pane'],
  },
  {
    id: 'fui-tabbed-pane',
    title: '<fui-tabbed-pane>',
    subtitle: 'LuaGuiElement type = "tabbed-pane"',
    category: 'element',
    summary: 'Multi-tab container holding <fui-tab> children. Emits add_tab(tab, content) in control.lua.',
    url: `${BASE}/classes/LuaGuiElement.html#add_tab`,
    fields: [
      { name: 'selected-index', desc: '1-based index of the active tab (selected_tab_index in Lua).' },
      { name: 'style', desc: 'tabbed_pane or custom tabbed_pane_style.' },
    ],
    example: '<fui-tabbed-pane name="tabs" selected-index="1">\n  <fui-tab caption="Power">...</fui-tab>\n</fui-tabbed-pane>',
    related: ['fui-tab', 'tabbed_pane_style', 'on_gui_selected_tab_changed'],
    aliases: ['tabbed-pane'],
  },
  {
    id: 'fui-tab',
    title: '<fui-tab>',
    subtitle: 'LuaGuiElement type = "tab"',
    category: 'element',
    summary: 'Individual tab header + panel content; must be a direct child of <fui-tabbed-pane>.',
    url: `${BASE}/classes/LuaGuiElement.html#add_tab`,
    fields: [
      { name: 'caption', desc: 'Text shown on the tab button (or inner text if single caption).' },
      { name: 'style', desc: 'tab or custom tab_style.' },
    ],
    example: '<fui-tab name="power_tab" caption="Power">\n  <fui-frame style="inside_deep_frame">...</fui-frame>\n</fui-tab>',
    related: ['fui-tabbed-pane', 'tab_style', 'on_gui_selected_tab_changed'],
    aliases: ['tab'],
  },
  {
    id: 'fui-label',
    title: '<fui-label>',
    subtitle: 'LuaGuiElement type = "label"',
    category: 'element',
    summary: 'Non-editable text display (supports Factorio headings, captions, and custom font colors).',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'caption', desc: 'Displayed text (attribute or inner text).' },
      { name: 'style', desc: 'label, caption_label, heading_1_label, heading_2_label, bold_label.' },
      { name: 'tooltip', desc: 'Hover tooltip text.' },
    ],
    example: '<fui-label style="heading_2_label">Active Cargo</fui-label>',
    related: ['label_style', 'caption'],
    aliases: ['label'],
  },
  {
    id: 'fui-button',
    title: '<fui-button>',
    subtitle: 'LuaGuiElement type = "button"',
    category: 'element',
    summary: 'Clickable text button that fires defines.events.on_gui_click when pressed.',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'caption', desc: 'Button text (attribute or inner text).' },
      { name: 'style', desc: 'button, confirm_button, red_button, red_back_button, back_button.' },
      { name: 'enabled', desc: 'false disables clicks and draws the disabled Factorio state.' },
      { name: 'tags', desc: 'JSON metadata table passed to event.element.tags in on_gui_click.' },
    ],
    example: '<fui-button name="go" style="confirm_button" tags=\'{"action":"go"}\'>Confirm</fui-button>',
    related: ['button_style', 'on_gui_click', 'tags'],
    aliases: ['button'],
  },
  {
    id: 'fui-sprite-button',
    title: '<fui-sprite-button>',
    subtitle: 'LuaGuiElement type = "sprite-button"',
    category: 'element',
    summary: 'Icon button (slot) with optional bottom-right item count badge; fires on_gui_click.',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'sprite', desc: 'Factorio SpritePath (e.g. item/iron-plate, entity/assembling-machine-2).' },
      { name: 'number', desc: 'Optional numeric count shown in the bottom-right corner.' },
      { name: 'style', desc: 'slot_button (default), yellow_slot_button, red_slot_button, tool_button.' },
      { name: 'tooltip', desc: 'Hover tooltip text.' },
    ],
    example: '<fui-sprite-button sprite="item/electronic-circuit" number="200" />',
    related: ['SpritePath', 'button_style', 'on_gui_click'],
    aliases: ['sprite-button'],
  },
  {
    id: 'fui-sprite',
    title: '<fui-sprite>',
    subtitle: 'LuaGuiElement type = "sprite"',
    category: 'element',
    summary: 'Static icon/image display using any Factorio SpritePath.',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'sprite', desc: 'Factorio SpritePath (e.g. space-location/vulcanus, utility/check_mark_green).' },
      { name: 'tooltip', desc: 'Optional hover tooltip.' },
    ],
    example: '<fui-sprite sprite="space-location/nauvis" tooltip="Nauvis" />',
    related: ['SpritePath', 'image_style', 'fui-sprite-button'],
  },
  {
    id: 'fui-progressbar',
    title: '<fui-progressbar>',
    subtitle: 'LuaGuiElement type = "progressbar"',
    category: 'element',
    summary: 'Horizontal progress indicator with value clamped to [0.0, 1.0].',
    url: `${BASE}/classes/LuaGuiElement.html#value`,
    fields: [
      { name: 'value', desc: 'Number between 0 and 1 (el.value = 0.75 in Lua).' },
      { name: 'style', desc: 'progressbar or custom progressbar_style.' },
    ],
    example: '<fui-progressbar name="charge" value="0.84" />',
    related: ['progressbar_style'],
    aliases: ['progressbar'],
  },
  {
    id: 'fui-textfield',
    title: '<fui-textfield>',
    subtitle: 'LuaGuiElement type = "textfield"',
    category: 'element',
    summary: 'Single-line text input firing on_gui_text_changed on edit and on_gui_confirmed on Enter.',
    url: `${BASE}/classes/LuaGuiElement.html#text`,
    fields: [
      { name: 'text', desc: 'Initial text string (el.text in Lua).' },
      { name: 'enabled', desc: 'false makes the field read-only/disabled.' },
      { name: 'style', desc: 'textbox or custom textbox_style.' },
    ],
    example: '<fui-textfield name="amount_input" text="1500" />',
    related: ['textbox_style', 'on_gui_text_changed', 'on_gui_confirmed'],
    aliases: ['textfield'],
  },
  {
    id: 'fui-checkbox',
    title: '<fui-checkbox>',
    subtitle: 'LuaGuiElement type = "checkbox"',
    category: 'element',
    summary: 'Boolean toggle with label; fires defines.events.on_gui_checked_state_changed.',
    url: `${BASE}/classes/LuaGuiElement.html#state`,
    fields: [
      { name: 'state', desc: '"true" or "false" boolean checked state (el.state in Lua).' },
      { name: 'caption', desc: 'Text next to the checkbox.' },
    ],
    example: '<fui-checkbox name="alarm" state="true">Enable alarm</fui-checkbox>',
    related: ['checkbox_style', 'on_gui_checked_state_changed'],
    aliases: ['checkbox'],
  },
  {
    id: 'fui-radiobutton',
    title: '<fui-radiobutton>',
    subtitle: 'LuaGuiElement type = "radiobutton"',
    category: 'element',
    summary: 'Mutually exclusive option within its parent container; fires on_gui_checked_state_changed.',
    url: `${BASE}/classes/LuaGuiElement.html#state`,
    fields: [
      { name: 'state', desc: '"true" or "false" selected state (el.state in Lua).' },
      { name: 'caption', desc: 'Text next to the radio circle.' },
    ],
    example: '<fui-radiobutton name="tier_2" state="true">Tier 2</fui-radiobutton>',
    related: ['radiobutton_style', 'on_gui_checked_state_changed'],
    aliases: ['radiobutton'],
  },
  {
    id: 'fui-drop-down',
    title: '<fui-drop-down>',
    subtitle: 'LuaGuiElement type = "drop-down"',
    category: 'element',
    summary: 'Popup selector list; fires defines.events.on_gui_selection_state_changed when picked.',
    url: `${BASE}/classes/LuaGuiElement.html#selected_index`,
    fields: [
      { name: 'items', desc: 'JSON array of option labels (el.items / get_item / add_item in Lua).' },
      { name: 'selected-index', desc: '1-based selected item index (el.selected_index in Lua).' },
    ],
    example: '<fui-drop-down name="planet" items=\'["Nauvis","Vulcanus"]\' selected-index="1" />',
    related: ['dropdown_style', 'on_gui_selection_state_changed'],
    aliases: ['drop-down'],
  },
  {
    id: 'fui-slider',
    title: '<fui-slider>',
    subtitle: 'LuaGuiElement type = "slider"',
    category: 'element',
    summary: 'Draggable numeric range control firing defines.events.on_gui_value_changed.',
    url: `${BASE}/classes/LuaGuiElement.html#slider_value`,
    fields: [
      { name: 'minimum-value / maximum-value', desc: 'Range bounds (get_slider_minimum / set_slider_minimum_maximum).' },
      { name: 'value', desc: 'Initial value (el.slider_value in Lua).' },
      { name: 'value-step', desc: 'Optional snap increment (set_slider_value_step in Lua).' },
    ],
    example: '<fui-slider name="rate" minimum-value="10" maximum-value="300" value-step="5" value="60" />',
    related: ['slider_style', 'on_gui_value_changed'],
    aliases: ['slider'],
  },
  {
    id: 'fui-line',
    title: '<fui-line>',
    subtitle: 'LuaGuiElement type = "line"',
    category: 'element',
    summary: 'Horizontal or vertical separator rule inside a frame or flow.',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'direction', desc: '"horizontal" (default) or "vertical".' },
    ],
    example: '<fui-line direction="horizontal" />',
    related: ['line_style'],
    aliases: ['line'],
  },
  {
    id: 'fui-choose-elem-button',
    title: '<fui-choose-elem-button>',
    subtitle: 'LuaGuiElement type = "choose-elem-button"',
    category: 'element',
    summary: 'Factorio 2.0 prototype slot selector (item, fluid, signal, recipe, space-location, quality, etc.); fires on_gui_elem_changed.',
    url: `${BASE}/classes/LuaGuiElement.html#elem_type`,
    fields: [
      { name: 'elem-type', desc: 'Prototype category: item, fluid, entity, signal, recipe, technology, space-location, quality, etc.' },
      { name: 'elem-value', desc: 'Initial prototype name (e.g. "iron-plate", "crude-oil").' },
    ],
    example: '<fui-choose-elem-button name="filter_slot" elem-type="item" elem-value="iron-plate" />',
    related: ['button_style', 'fui-sprite-button'],
    aliases: ['choose-elem-button', 'elem_type', 'elem-type'],
  },
  {
    id: 'fui-switch',
    title: '<fui-switch>',
    subtitle: 'LuaGuiElement type = "switch"',
    category: 'element',
    summary: 'Two- or three-state Factorio toggle switch with optional left and right labels; fires on_gui_switch_state_changed.',
    url: `${BASE}/classes/LuaGuiElement.html#switch_state`,
    fields: [
      { name: 'switch-state', desc: '"left", "none" (when allow-none-state is true), or "right".' },
      { name: 'allow-none-state', desc: '"true" enables a neutral middle state.' },
      { name: 'left-label-caption / right-label-caption', desc: 'Labels displayed on either side of the switch track.' },
    ],
    example: '<fui-switch name="mode_sw" switch-state="right" left-label-caption="Manual" right-label-caption="Auto" />',
    related: ['switch_style'],
    aliases: ['switch', 'switch_state', 'switch-state'],
  },
  {
    id: 'fui-list-box',
    title: '<fui-list-box>',
    subtitle: 'LuaGuiElement type = "list-box"',
    category: 'element',
    summary: 'Scrollable vertical list of selectable rows; fires defines.events.on_gui_selection_state_changed.',
    url: `${BASE}/classes/LuaGuiElement.html#items`,
    fields: [
      { name: 'items', desc: 'JSON array of row captions (supports Factorio rich-text [img=...] and [color=...]).' },
      { name: 'selected-index', desc: '1-based selected row index.' },
    ],
    example: '<fui-list-box name="stops" items=\'["[item=iron-plate] Iron Mine","[item=copper-plate] Copper Smelter"]\' selected-index="1" />',
    related: ['list_box_style', 'fui-drop-down'],
    aliases: ['list-box'],
  },
  {
    id: 'fui-empty-widget',
    title: '<fui-empty-widget>',
    subtitle: 'LuaGuiElement type = "empty-widget"',
    category: 'element',
    summary: 'Flexible spacer or draggable window handle (when styled with draggable_space / draggable_space_header).',
    url: `${BASE}/classes/LuaGuiElement.html`,
    fields: [
      { name: 'style', desc: 'empty_widget (invisible spacer) or draggable_space (striped grip handle).' },
    ],
    example: '<fui-empty-widget style="draggable_space" />',
    related: ['empty_widget_style', 'fui-frame'],
    aliases: ['empty-widget'],
  },
  {
    id: 'fui-style',
    title: '<fui-style>',
    subtitle: 'data.raw["gui-style"].default[name]',
    category: 'concept',
    summary: 'Declares a custom Factorio gui-style prototype emitted into data.lua and compiled live in the preview.',
    url: `${BASE}/classes/LuaStyle.html`,
    fields: [
      { name: 'name', desc: 'Unique style name referenced by style="..." on <fui-*> elements.' },
      { name: 'type', desc: 'Factorio style specification type (e.g. frame_style, button_style, horizontal_flow_style).' },
      { name: 'parent', desc: 'Base style to inherit graphics and defaults from (e.g. button, inside_shallow_frame).' },
      { name: 'properties', desc: 'padding, margin, minimal_width, height, horizontal_spacing, font_color, horizontally_stretchable, etc.' },
    ],
    example: '<fui-style name="my_card" type="frame_style" parent="inside_shallow_frame" padding="10" minimal_width="320" />',
    related: ['frame_style', 'button_style', 'horizontal_flow_style'],
  },

  // --- Style Specifications ---
  {
    id: 'frame_style',
    title: 'frame_style',
    subtitle: 'FrameStyleSpecification',
    category: 'style',
    summary: 'Controls frame 9-slice background, padding, header/title spacing, and container sizing.',
    url: `${BASE}/types/FrameStyleSpecification.html`,
    fields: [
      { name: 'Common vanilla styles', desc: 'frame, inside_shallow_frame, inside_deep_frame, subheader_frame, entity_frame.' },
      { name: 'Key properties', desc: 'padding, minimal_width, maximal_width, horizontally_stretchable, vertical_spacing.' },
    ],
    related: ['fui-frame', 'fui-style'],
  },
  {
    id: 'button_style',
    title: 'button_style',
    subtitle: 'ButtonStyleSpecification',
    category: 'style',
    summary: 'Controls button graphics (default/hovered/clicked/disabled), font, padding, and min size.',
    url: `${BASE}/types/ButtonStyleSpecification.html`,
    fields: [
      { name: 'Common vanilla styles', desc: 'button, confirm_button, red_button, red_back_button, back_button, slot_button, yellow_slot_button, tool_button.' },
      { name: 'Key properties', desc: 'minimal_width, height, left_padding, right_padding, font, default_font_color.' },
    ],
    related: ['fui-button', 'fui-sprite-button'],
  },
  {
    id: 'label_style',
    title: 'label_style',
    subtitle: 'LabelStyleSpecification',
    category: 'style',
    summary: 'Controls text font, color, wrapping (single_line), and alignment for <fui-label>.',
    url: `${BASE}/types/LabelStyleSpecification.html`,
    fields: [
      { name: 'Common vanilla styles', desc: 'label, caption_label, heading_1_label, heading_2_label, bold_label, info_label.' },
      { name: 'Key properties', desc: 'font, font_color, single_line, horizontal_align, maximal_width.' },
    ],
    related: ['fui-label'],
  },
  {
    id: 'flow_style',
    title: 'flow_style',
    subtitle: 'FlowStyleSpecification',
    category: 'style',
    summary: 'Base style for <fui-flow> containers supporting spacing, padding, and alignment.',
    url: `${BASE}/types/FlowStyleSpecification.html`,
    related: ['horizontal_flow_style', 'vertical_flow_style', 'fui-flow'],
  },
  {
    id: 'horizontal_flow_style',
    title: 'horizontal_flow_style',
    subtitle: 'HorizontalFlowStyleSpecification',
    category: 'style',
    summary: 'Row flow style with horizontal_spacing and vertical_align ("top" | "center" | "bottom").',
    url: `${BASE}/types/HorizontalFlowStyleSpecification.html`,
    related: ['fui-flow', 'flow_style'],
  },
  {
    id: 'vertical_flow_style',
    title: 'vertical_flow_style',
    subtitle: 'VerticalFlowStyleSpecification',
    category: 'style',
    summary: 'Column flow style with vertical_spacing and horizontal_align ("left" | "center" | "right").',
    url: `${BASE}/types/VerticalFlowStyleSpecification.html`,
    related: ['fui-flow', 'flow_style'],
  },
  {
    id: 'table_style',
    title: 'table_style',
    subtitle: 'TableStyleSpecification',
    category: 'style',
    summary: 'Grid style controlling horizontal_spacing, vertical_spacing, cell_padding, and cell alignment.',
    url: `${BASE}/types/TableStyleSpecification.html`,
    related: ['fui-table'],
  },
  {
    id: 'scroll_pane_style',
    title: 'scroll_pane_style',
    subtitle: 'ScrollPaneStyleSpecification',
    category: 'style',
    summary: 'Controls scroll-pane background, padding, and maximal_height before scrollbars appear.',
    url: `${BASE}/types/ScrollPaneStyleSpecification.html`,
    related: ['fui-scroll-pane'],
  },
  {
    id: 'tabbed_pane_style',
    title: 'tabbed_pane_style',
    subtitle: 'TabbedPaneStyleSpecification',
    category: 'style',
    summary: 'Controls tab strip container and tab content frame graphics for <fui-tabbed-pane>.',
    url: `${BASE}/types/TabbedPaneStyleSpecification.html`,
    related: ['fui-tabbed-pane', 'tab_style'],
  },
  {
    id: 'tab_style',
    title: 'tab_style',
    subtitle: 'TabStyleSpecification',
    category: 'style',
    summary: 'Controls individual tab button states (default, hovered, selected) inside a tabbed-pane.',
    url: `${BASE}/types/TabStyleSpecification.html`,
    related: ['fui-tab', 'tabbed_pane_style'],
  },
  {
    id: 'progressbar_style',
    title: 'progressbar_style',
    subtitle: 'ProgressBarStyleSpecification',
    category: 'style',
    summary: 'Controls bar track, fill color/sprite, and bar_width for <fui-progressbar>.',
    url: `${BASE}/types/ProgressBarStyleSpecification.html`,
    related: ['fui-progressbar'],
  },
  {
    id: 'textbox_style',
    title: 'textbox_style',
    subtitle: 'TextBoxStyleSpecification',
    category: 'style',
    summary: 'Controls default/active background, font, and width for <fui-textfield>.',
    url: `${BASE}/types/TextBoxStyleSpecification.html`,
    related: ['fui-textfield'],
  },
  {
    id: 'checkbox_style',
    title: 'checkbox_style',
    subtitle: 'CheckBoxStyleSpecification',
    category: 'style',
    summary: 'Controls checkbox mark sprites, label spacing, and font color.',
    url: `${BASE}/types/CheckBoxStyleSpecification.html`,
    related: ['fui-checkbox'],
  },
  {
    id: 'radiobutton_style',
    title: 'radiobutton_style',
    subtitle: 'RadioButtonStyleSpecification',
    category: 'style',
    summary: 'Controls radiobutton circle sprites, label spacing, and font color.',
    url: `${BASE}/types/RadioButtonStyleSpecification.html`,
    related: ['fui-radiobutton'],
  },
  {
    id: 'dropdown_style',
    title: 'dropdown_style',
    subtitle: 'DropDownStyleSpecification',
    category: 'style',
    summary: 'Combines button_style, dropdown arrow icon, and list_box_style for <fui-drop-down>.',
    url: `${BASE}/types/DropDownStyleSpecification.html`,
    related: ['fui-drop-down'],
  },
  {
    id: 'slider_style',
    title: 'slider_style',
    subtitle: 'SliderStyleSpecification',
    category: 'style',
    summary: 'Controls empty_bar, full_bar, and draggable thumb button for <fui-slider>.',
    url: `${BASE}/types/SliderStyleSpecification.html`,
    related: ['fui-slider'],
  },
  {
    id: 'image_style',
    title: 'image_style',
    subtitle: 'ImageStyleSpecification',
    category: 'style',
    summary: 'Controls sizing and stretch behavior for <fui-sprite>.',
    url: `${BASE}/types/ImageStyleSpecification.html`,
    related: ['fui-sprite', 'SpritePath'],
  },
  {
    id: 'line_style',
    title: 'line_style',
    subtitle: 'LineStyleSpecification',
    category: 'style',
    summary: 'Controls separator line border texture and thickness for <fui-line>.',
    url: `${BASE}/types/LineStyleSpecification.html`,
    related: ['fui-line'],
  },
  {
    id: 'empty_widget_style',
    title: 'empty_widget_style',
    subtitle: 'EmptyWidgetStyleSpecification',
    category: 'style',
    summary: 'Controls empty spacers and draggable window handles (draggable_space, draggable_space_header).',
    url: `${BASE}/types/EmptyWidgetStyleSpecification.html`,
    related: ['fui-empty-widget'],
  },

  // --- GUI Events ---
  {
    id: 'on_gui_click',
    title: 'defines.events.on_gui_click',
    subtitle: 'GUI Event',
    category: 'event',
    summary: 'Fired when a player clicks a button, sprite-button, or other clickable LuaGuiElement.',
    url: `${BASE}/events.html#on_gui_click`,
    fields: [
      { name: 'event.element', desc: 'The clicked LuaGuiElement.' },
      { name: 'event.player_index', desc: '1-based index of the player.' },
      { name: 'event.button', desc: 'Mouse button (defines.mouse_button_type.left/right/middle).' },
      { name: 'event.alt / control / shift', desc: 'Modifier key booleans.' },
    ],
    example: 'script.on_event(defines.events.on_gui_click, function(event)\n  if event.element.tags.action == "accept" then ... end\nend)',
    related: ['fui-button', 'fui-sprite-button', 'tags'],
  },
  {
    id: 'on_gui_checked_state_changed',
    title: 'defines.events.on_gui_checked_state_changed',
    subtitle: 'GUI Event',
    category: 'event',
    summary: 'Fired when a checkbox or radiobutton changes its boolean .state.',
    url: `${BASE}/events.html#on_gui_checked_state_changed`,
    fields: [
      { name: 'event.element', desc: 'The checkbox or radiobutton; read event.element.state.' },
    ],
    example: 'script.on_event(defines.events.on_gui_checked_state_changed, function(e)\n  refs.panel.visible = e.element.state\nend)',
    related: ['fui-checkbox', 'fui-radiobutton'],
  },
  {
    id: 'on_gui_selection_state_changed',
    title: 'defines.events.on_gui_selection_state_changed',
    subtitle: 'GUI Event',
    category: 'event',
    summary: 'Fired when a drop-down or list-box changes its 1-based .selected_index.',
    url: `${BASE}/events.html#on_gui_selection_state_changed`,
    fields: [
      { name: 'event.element.selected_index', desc: '1-based index of the newly chosen item.' },
      { name: 'event.element.get_item(idx)', desc: 'Returns the string caption at index idx.' },
    ],
    related: ['fui-drop-down'],
  },
  {
    id: 'on_gui_selected_tab_changed',
    title: 'defines.events.on_gui_selected_tab_changed',
    subtitle: 'GUI Event',
    category: 'event',
    summary: 'Fired when a player switches tabs in a <fui-tabbed-pane>.',
    url: `${BASE}/events.html#on_gui_selected_tab_changed`,
    fields: [
      { name: 'event.element.selected_tab_index', desc: '1-based index of the active tab.' },
    ],
    related: ['fui-tabbed-pane', 'fui-tab'],
  },
  {
    id: 'on_gui_value_changed',
    title: 'defines.events.on_gui_value_changed',
    subtitle: 'GUI Event',
    category: 'event',
    summary: 'Fired continuously as a player drags a <fui-slider>.',
    url: `${BASE}/events.html#on_gui_value_changed`,
    fields: [
      { name: 'event.element.slider_value', desc: 'Current numeric slider value.' },
    ],
    related: ['fui-slider'],
  },
  {
    id: 'on_gui_text_changed',
    title: 'defines.events.on_gui_text_changed',
    subtitle: 'GUI Event',
    category: 'event',
    summary: 'Fired on every edit to a <fui-textfield>.',
    url: `${BASE}/events.html#on_gui_text_changed`,
    fields: [
      { name: 'event.text', desc: 'The updated text string (same as event.element.text).' },
    ],
    related: ['fui-textfield', 'on_gui_confirmed'],
  },
  {
    id: 'on_gui_confirmed',
    title: 'defines.events.on_gui_confirmed',
    subtitle: 'GUI Event',
    category: 'event',
    summary: 'Fired when a player presses Enter inside a <fui-textfield>.',
    url: `${BASE}/events.html#on_gui_confirmed`,
    related: ['fui-textfield', 'on_gui_text_changed'],
  },

  // --- Key Concepts & Properties ---
  {
    id: 'SpritePath',
    title: 'SpritePath (sprite)',
    subtitle: 'Concept',
    category: 'concept',
    summary: 'Slash-separated prototype sprite reference (<type>/<name>) such as item/iron-plate, entity/assembling-machine-2, fluid/water, quality/legendary, utility/close.',
    url: `${BASE}/concepts/SpritePath.html`,
    fields: [
      { name: 'Icon picker shorthand', desc: 'e/ entity, f/ fluid, i/ item, g/ item-group, q/ quality, r/ recipe, s/ space-location, t/ technology, l/ tile, u/ utility, v/ virtual-signal.' },
    ],
    related: ['fui-sprite-button', 'fui-sprite'],
    aliases: ['sprite'],
  },
  {
    id: 'tags',
    title: 'tags',
    subtitle: 'LuaGuiElement.tags',
    category: 'property',
    summary: 'Custom key-value table attached to any element (e.g. tags=\'{"action":"accept"}\') for routing GUI events without brittle element names.',
    url: `${BASE}/classes/LuaGuiElement.html#tags`,
    example: '<fui-button tags=\'{"action":"pin","item":"steel-plate"}\'>Pin</fui-button>',
    related: ['on_gui_click', 'fui-button'],
  },
  {
    id: 'caption',
    title: 'caption',
    subtitle: 'LuaGuiElement.caption (LocalisedString)',
    category: 'property',
    summary: 'Text shown on frames, buttons, labels, checkboxes, radiobuttons, and tabs. In Lua, accepts plain strings or LocalisedString arrays like {"", "Count: ", n}.',
    url: `${BASE}/classes/LuaGuiElement.html#caption`,
    related: ['fui-label', 'fui-button', 'fui-frame'],
  },
  {
    id: 'storage',
    title: 'storage',
    subtitle: 'Factorio 2.0 Persistent Mod Table',
    category: 'concept',
    summary: 'Factorio 2.0 renamed the per-mod persistent table from global to storage. Use storage to keep state between GUI events in Test Lua.',
    url: `${BASE}/defines.html`,
    example: 'storage.count = (storage.count or 0) + 1',
    aliases: ['global'],
  },
  {
    id: 'LuaGuiElement-methods',
    title: 'LuaGuiElement: add / clear / destroy',
    subtitle: 'Dynamic GUI Tree Mutation',
    category: 'property',
    summary: 'Mutate GUI trees dynamically at runtime: el.add{ type = ... } appends children, el.clear() removes all children, el.destroy() removes el and sets el.valid = false.',
    url: `${BASE}/classes/LuaGuiElement.html#add`,
    fields: [
      { name: 'el.add{ type, name, style, caption, ... }', desc: 'Creates and returns a new child LuaGuiElement.' },
      { name: 'el.clear()', desc: 'Destroys every child of el.' },
      { name: 'el.destroy()', desc: 'Destroys el and marks el.valid = false.' },
      { name: 'el.valid', desc: 'Always check before mutating cached element references.' },
    ],
    aliases: ['add', 'clear', 'destroy', 'valid', 'add_tab'],
  },
  {
    id: 'LuaStyle',
    title: 'LuaStyle (style)',
    subtitle: 'LuaGuiElement.style',
    category: 'property',
    summary: 'Assign el.style = "confirm_button" in Lua to switch an element to any style from data.raw["gui-style"].default, or read el.style.name.',
    url: `${BASE}/classes/LuaStyle.html`,
    aliases: ['style'],
  },
  {
    id: 'script-on-event',
    title: 'script.on_event',
    subtitle: 'LuaBootstrap.on_event',
    category: 'concept',
    summary: 'Registers a Lua handler function for one or more defines.events.* IDs.',
    url: `${BASE}/events.html`,
    example: 'script.on_event(defines.events.on_gui_click, function(event)\n  game.print(event.element.name)\nend)',
    aliases: ['on_event', 'script', 'defines'],
  },
];

const DOC_BY_KEY = new Map<string, FactorioDocEntry>();
for (const entry of FACTORIO_DOCS) {
  DOC_BY_KEY.set(entry.id.toLowerCase(), entry);
  for (const alias of entry.aliases ?? []) {
    const key = alias.toLowerCase();
    if (!DOC_BY_KEY.has(key)) DOC_BY_KEY.set(key, entry);
  }
}

export function lookupFactorioDoc(token: string): FactorioDocEntry | null {
  const clean = token.trim().toLowerCase().replace(/^<\/?/, '').replace(/[/>]*$/, '');
  if (!clean) return null;
  const direct = DOC_BY_KEY.get(clean);
  if (direct) return direct;
  // Attribute aliases like value-step -> fui-slider, selected-index -> fui-drop-down, column-count -> fui-table.
  if (clean === 'column-count' || clean === 'column_count') return DOC_BY_KEY.get('fui-table') ?? null;
  if (clean === 'selected-index' || clean === 'selected_index' || clean === 'items') return DOC_BY_KEY.get('fui-drop-down') ?? null;
  if (clean === 'selected_tab_index') return DOC_BY_KEY.get('fui-tabbed-pane') ?? null;
  if (clean === 'slider_value' || clean === 'minimum-value' || clean === 'maximum-value' || clean === 'value-step') {
    return DOC_BY_KEY.get('fui-slider') ?? null;
  }
  if (clean === 'direction') return DOC_BY_KEY.get('fui-flow') ?? null;
  return null;
}

export function searchFactorioDocs(query: string): FactorioDocEntry[] {
  const trimmed = query.trim();
  if (!trimmed) return [...FACTORIO_DOCS];
  const ranked: { entry: FactorioDocEntry; score: number }[] = [];
  for (const entry of FACTORIO_DOCS) {
    const score = fuzzyScoreAny(trimmed, [
      entry.id,
      entry.title,
      entry.subtitle,
      entry.summary,
      ...(entry.aliases ?? []),
    ]);
    if (score !== null) ranked.push({ entry, score });
  }
  ranked.sort((a, b) => b.score - a.score || (a.entry.title < b.entry.title ? -1 : 1));
  return ranked.map((r) => r.entry);
}

export interface FactorioDocHit {
  entry: FactorioDocEntry;
  from: number;
  to: number;
}

/** Extracts the identifier under a character offset and resolves its Factorio doc entry. */
export function lookupFactorioDocAtOffset(source: string, offset: number): FactorioDocHit | null {
  const pos = Math.max(0, Math.min(offset, source.length));
  const lineStart = source.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const lineEndRaw = source.indexOf('\n', pos);
  const lineEnd = lineEndRaw === -1 ? source.length : lineEndRaw;
  const text = source.slice(lineStart, lineEnd);
  const rel = pos - lineStart;

  let start = rel;
  let end = rel;
  while (start > 0 && /[a-zA-Z0-9_-]/.test(text[start - 1] ?? '')) start--;
  while (end < text.length && /[a-zA-Z0-9_-]/.test(text[end] ?? '')) end++;
  if (start === end) return null;

  const entry = lookupFactorioDoc(text.slice(start, end));
  if (!entry) return null;
  return { entry, from: lineStart + start, to: lineStart + end };
}
