// What the library knows of the game's GUI styles: per style type, the properties it understands and the shape of
// each value. A property outside these lists is kept as unknown (normalise.ts), which is how a property the game
// adds later shows up in the parity report. The lists are the game's as of 2.1.25 (KNOWN_GAME_VERSIONS).

export type StyleSafeParseResult =
  | { success: true; data: unknown }
  | { success: false; error: { issues: Array<{ message: string }> } };

export interface StyleValueSchema {
  safeParse(value: unknown): StyleSafeParseResult;
}

/** Game versions these lists were checked against. A newer game still runs; check names what is new. */
export const KNOWN_GAME_VERSIONS = ['2.1.25'];

/** BaseStyleSpecification: every style type has these. */
export const BASE_PROPERTIES = [
  'parent', 'type', 'horizontal_align', 'vertical_align', 'ignored_by_search', 'never_hide_by_search',
  'horizontally_stretchable', 'vertically_stretchable', 'horizontally_squashable', 'vertically_squashable',
  'natural_size', 'size', 'width', 'height', 'minimal_width', 'maximal_width', 'minimal_height', 'maximal_height',
  'natural_width', 'natural_height', 'padding', 'top_padding', 'right_padding', 'bottom_padding', 'left_padding',
  'margin', 'top_margin', 'right_margin', 'bottom_margin', 'left_margin', 'effect', 'effect_opacity', 'tooltip',
];

/** Each style type's own properties, beyond the base ones. */
export const TYPE_PROPERTIES: Record<string, string[]> = {
  activity_bar_style: ['bar', 'bar_background', 'bar_size_ratio', 'bar_width', 'color', 'speed'],
  button_style: ['clicked_font_color', 'clicked_graphical_set', 'clicked_vertical_offset', 'default_font_color', 'default_graphical_set', 'disabled_font_color', 'disabled_graphical_set', 'draw_shadow_under_picture', 'font', 'hovered_font_color', 'hovered_graphical_set', 'icon_horizontal_align', 'invert_colors_of_picture_when_disabled', 'invert_colors_of_picture_when_hovered_or_toggled', 'left_click_sound', 'pie_progress_color', 'selected_clicked_font_color', 'selected_clicked_graphical_set', 'selected_font_color', 'selected_graphical_set', 'selected_hovered_font_color', 'selected_hovered_graphical_set', 'strikethrough_color'],
  camera_style: ['graphical_set'],
  checkbox_style: ['checkmark', 'clicked_graphical_set', 'default_graphical_set', 'disabled_checkmark', 'disabled_font_color', 'disabled_graphical_set', 'font', 'font_color', 'hovered_graphical_set', 'intermediate_mark', 'left_click_sound', 'selected_clicked_graphical_set', 'selected_graphical_set', 'selected_hovered_graphical_set', 'text_padding'],
  double_slider_style: ['button', 'draw_notches', 'empty_bar', 'empty_bar_disabled', 'full_bar', 'full_bar_disabled', 'high_button', 'notch'],
  dropdown_style: ['button_style', 'icon', 'list_box_style', 'opened_sound', 'selector_and_title_spacing'],
  empty_widget_style: ['graphical_set'],
  flow_style: ['horizontal_spacing', 'max_on_row', 'vertical_spacing'],
  frame_style: ['background_graphical_set', 'border', 'drag_by_title', 'graphical_set', 'header_background', 'header_filler_style', 'header_flow_style', 'horizontal_flow_style', 'title_style', 'use_header_filler', 'vertical_flow_style'],
  glow_style: ['image_set'],
  graph_style: ['background_color', 'data_line_highlight_distance', 'font', 'graph_right_margin', 'graph_top_margin', 'grid_lines_color', 'guide_lines_color', 'horizontal_label_style', 'horizontal_labels_margin', 'line_colors', 'minimal_horizontal_label_spacing', 'minimal_vertical_label_spacing', 'selection_dot_radius', 'vertical_label_style', 'vertical_labels_margin'],
  horizontal_flow_style: ['horizontal_spacing'],
  horizontal_scrollbar_style: ['background_graphical_set', 'thumb_button_style'],
  image_style: ['graphical_set', 'invert_colors_of_picture_when_hovered_or_toggled', 'stretch_image_to_widget_size'],
  label_style: ['clicked_font_color', 'disabled_font_color', 'font', 'font_color', 'game_controller_hovered_font_color', 'hovered_font_color', 'parent_hovered_font_color', 'rich_text_highlight_error_color', 'rich_text_highlight_ok_color', 'rich_text_highlight_warning_color', 'rich_text_setting', 'single_line', 'underlined'],
  line_style: ['border'],
  list_box_style: ['item_style', 'scroll_pane_style'],
  minimap_style: ['graphical_set'],
  progressbar_style: ['bar', 'bar_background', 'bar_width', 'color', 'embed_text_in_bar', 'filled_font_color', 'font', 'font_color', 'other_colors', 'side_text_padding'],
  radiobutton_style: ['clicked_graphical_set', 'default_graphical_set', 'disabled_font_color', 'disabled_graphical_set', 'font', 'font_color', 'hovered_graphical_set', 'left_click_sound', 'selected_clicked_graphical_set', 'selected_graphical_set', 'selected_hovered_graphical_set', 'text_padding'],
  scroll_pane_style: ['always_draw_borders', 'background_graphical_set', 'dont_force_clipping_rect_for_contents', 'extra_left_margin_when_activated', 'extra_padding_when_activated', 'extra_right_margin_when_activated', 'extra_right_padding_when_activated', 'extra_top_margin_when_activated', 'extra_top_padding_when_activated', 'graphical_set', 'horizontal_scrollbar_style', 'scrollbars_go_outside', 'vertical_flow_style', 'vertical_scrollbar_style'],
  slider_style: ['button', 'draw_notches', 'empty_bar', 'empty_bar_disabled', 'full_bar', 'full_bar_disabled', 'notch'],
  speech_bubble_style: ['arrow_graphical_set', 'arrow_indent', 'close_color', 'frame_style', 'label_style', 'pass_through_mouse'],
  switch_style: ['active_label', 'button', 'default_background', 'disabled_background', 'hover_background', 'inactive_label', 'left_button_position', 'middle_button_position', 'right_button_position'],
  tab_style: ['badge_font', 'badge_horizontal_spacing', 'clicked_graphical_set', 'default_badge_font_color', 'default_badge_graphical_set', 'default_font_color', 'default_graphical_set', 'disabled_badge_font_color', 'disabled_badge_graphical_set', 'disabled_font_color', 'disabled_graphical_set', 'font', 'game_controller_selected_hovered_graphical_set', 'hover_badge_graphical_set', 'hovered_graphical_set', 'increase_height_when_selected', 'left_click_sound', 'left_edge_selected_graphical_set', 'override_graphics_on_edges', 'press_badge_graphical_set', 'right_edge_selected_graphical_set', 'selected_badge_font_color', 'selected_badge_graphical_set', 'selected_font_color', 'selected_graphical_set'],
  tabbed_pane_style: ['tab_container', 'tab_content_frame', 'vertical_spacing'],
  table_style: ['apply_row_graphical_set_per_column', 'background_graphical_set', 'border', 'bottom_cell_padding', 'cell_padding', 'clicked_graphical_set', 'column_alignments', 'column_ordering_ascending_button_style', 'column_ordering_descending_button_style', 'column_widths', 'default_row_graphical_set', 'horizontal_spacing', 'hovered_graphical_set', 'inactive_column_ordering_ascending_button_style', 'inactive_column_ordering_descending_button_style', 'left_cell_padding', 'odd_row_graphical_set', 'right_cell_padding', 'selected_clicked_graphical_set', 'selected_graphical_set', 'selected_hovered_graphical_set', 'top_cell_padding', 'vertical_spacing', 'wide_as_column_count'],
  technology_slot_style: ['clicked_font_color', 'clicked_graphical_set', 'clicked_ingredients_background', 'clicked_overlay', 'default_background_shadow', 'default_font_color', 'default_graphical_set', 'default_ingredients_background', 'disabled_font_color', 'disabled_graphical_set', 'disabled_ingredients_background', 'drag_handle_style', 'font', 'highlighted_graphical_set', 'highlighted_ingredients_background', 'hovered_font_color', 'hovered_graphical_set', 'hovered_ingredients_background', 'hovered_level_band', 'hovered_level_font_color', 'hovered_level_range_band', 'hovered_level_range_font_color', 'ingredient_icon_overlap', 'ingredient_icon_size', 'ingredients_height', 'ingredients_padding', 'left_click_sound', 'level_band', 'level_band_height', 'level_band_width', 'level_font', 'level_font_color', 'level_offset_x', 'level_offset_y', 'level_range_band', 'level_range_font', 'level_range_font_color', 'level_range_offset_x', 'level_range_offset_y', 'pie_progress_color', 'progress_bar', 'progress_bar_background', 'progress_bar_color', 'progress_bar_height', 'progress_bar_shadow', 'selected_clicked_font_color', 'selected_clicked_graphical_set', 'selected_font_color', 'selected_graphical_set', 'selected_hovered_font_color', 'selected_hovered_graphical_set', 'strikethrough_color'],
  textbox_style: ['active_background', 'default_background', 'disabled_background', 'disabled_font_color', 'font', 'font_color', 'game_controller_hovered_background', 'rich_text_highlight_error_color', 'rich_text_highlight_ok_color', 'rich_text_highlight_warning_color', 'rich_text_setting', 'selected_rich_text_highlight_error_color', 'selected_rich_text_highlight_ok_color', 'selected_rich_text_highlight_warning_color', 'selection_background_color'],
  vertical_flow_style: ['vertical_spacing'],
  vertical_scrollbar_style: ['background_graphical_set', 'thumb_button_style'],
};

const BASE_PROPERTY_SET = new Set(BASE_PROPERTIES);
const TYPE_PROPERTY_SETS: Record<string, Set<string>> = Object.fromEntries(
  Object.entries(TYPE_PROPERTIES).map(([k, v]) => [k, new Set(v)]),
);

const ok = (data: unknown): StyleSafeParseResult => ({ success: true, data });
const fail = (message: string): StyleSafeParseResult => ({ success: false, error: { issues: [{ message }] } });

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const makeSchema = (check: (v: unknown) => string | null): StyleValueSchema => ({
  safeParse(value: unknown): StyleSafeParseResult {
    const err = check(value);
    return err === null ? ok(value) : fail(err);
  },
});

const num = makeSchema((v) => (isFiniteNumber(v) ? null : 'Expected number'));
const bool = makeSchema((v) => (typeof v === 'boolean' ? null : 'Expected boolean'));
const str = makeSchema((v) => (typeof v === 'string' ? null : 'Expected string'));
const anyVal = makeSchema(() => null);
const object = makeSchema((v) => (isPlainObject(v) ? null : 'Expected object'));
/** A nested style: a style's name, or a style specification with its own `type`. */
const nested = makeSchema((v) => (typeof v === 'string' || isPlainObject(v) ? null : 'Expected string or object'));

const makeEnum = (values: readonly string[]): StyleValueSchema => {
  const allowed = new Set(values);
  const label = values.join(' | ');
  return makeSchema((v) => (typeof v === 'string' && allowed.has(v) ? null : `Expected one of: ${label}`));
};

const COLOUR_KEYS = new Set(['r', 'g', 'b', 'a']);
const colour = makeSchema((v) => {
  if (Array.isArray(v)) {
    if (v.length <= 4 && v.every(isFiniteNumber)) return null;
    return 'Expected color array of 0-4 numbers';
  }
  if (isPlainObject(v)) {
    for (const [k, val] of Object.entries(v)) {
      if (!COLOUR_KEYS.has(k)) return `Unrecognized color key "${k}"`;
      if (val !== undefined && !isFiniteNumber(val)) return `Expected number for color.${k}`;
    }
    return null;
  }
  return 'Expected color array or { r, g, b, a } object';
});

const stretch = makeEnum(['on', 'off', 'auto', 'stretch_and_expand']);
const sizeValue = makeSchema((v) => {
  if (isFiniteNumber(v)) return null;
  if (Array.isArray(v) && v.length === 2 && isFiniteNumber(v[0]) && isFiniteNumber(v[1])) return null;
  return 'Expected number or [width, height] tuple';
});
const spacingValue = makeSchema((v) => (isFiniteNumber(v) || Array.isArray(v) ? null : 'Expected number or array'));

const EXACT: Record<string, StyleValueSchema> = {
  parent: str,
  type: str,
  horizontal_align: makeEnum(['left', 'center', 'right']),
  vertical_align: makeEnum(['top', 'center', 'bottom']),
  icon_horizontal_align: makeEnum(['left', 'center', 'right']),
  horizontally_stretchable: stretch,
  vertically_stretchable: stretch,
  horizontally_squashable: stretch,
  vertically_squashable: stretch,
  size: sizeValue,
  natural_size: sizeValue,
  horizontal_spacing: spacingValue,
  font: str,
  badge_font: str,
  level_font: str,
  level_range_font: str,
  tooltip: str,
  effect: str,
  rich_text_setting: str,
  other_colors: anyVal,
  line_colors: anyVal,
  column_widths: anyVal,
  column_alignments: anyVal,
  left_click_sound: anyVal,
  opened_sound: anyVal,
  border: object,
  embed_text_in_bar: bool,
  progress_bar_shadow: object,
  icon: object,
  button: nested,
  high_button: nested,
  tab_container: nested,
  tab_content_frame: nested,
  active_label: nested,
  inactive_label: nested,
};

/** The schema of a known property's value, by its name. */
export function valueSchema(property: string): StyleValueSchema {
  const exact = EXACT[property];
  if (exact) return exact;
  if (/_color$|^color$/.test(property)) return colour;
  if (/_style$/.test(property)) return nested;
  if (/graphical_set$|_background(_shadow)?$|^bar$|_bar(_disabled)?$|^notch$|checkmark$|_mark$|^image_set$|_band$|_overlay$|^progress_bar$/.test(property)) return object;
  if (/^(single_line|underlined|.*_by_.*|use_.*|draw_.*|embed_.*|always_.*|dont_.*|scrollbars_.*|apply_.*|wide_.*|increase_.*|override_.*|pass_.*|invert_.*|stretch_.*|ignored_.*|never_.*)$/.test(property)) return bool;
  return num;
}

/** Whether `property` is known for a style of `type`. */
export function isKnown(type: string, property: string): boolean {
  return BASE_PROPERTY_SET.has(property) || (TYPE_PROPERTY_SETS[type]?.has(property) ?? false);
}

/** Shorthands: setting the key in a child replaces what a parent set for each of the listed properties. */
export const SHORTHANDS: Record<string, string[]> = {
  padding: ['top_padding', 'right_padding', 'bottom_padding', 'left_padding'],
  margin: ['top_margin', 'right_margin', 'bottom_margin', 'left_margin'],
  cell_padding: ['top_cell_padding', 'right_cell_padding', 'bottom_cell_padding', 'left_cell_padding'],
  size: ['width', 'height', 'minimal_width', 'maximal_width', 'minimal_height', 'maximal_height'],
  width: ['minimal_width', 'maximal_width'],
  height: ['minimal_height', 'maximal_height'],
  natural_size: ['natural_width', 'natural_height'],
};

/** Properties whose value is a style specification, folded with the parent's like a style. */
export function isNestedStyle(property: string): boolean {
  return /_style$/.test(property) && property !== 'type';
}
