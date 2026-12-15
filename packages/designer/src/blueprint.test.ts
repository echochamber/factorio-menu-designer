import { describe, expect, it } from 'vitest';
import {
  collectSprites,
  compileCustomStylesCss,
  detectBlueprintFormat,
  emitControlLua,
  emitDataLua,
  parseBlueprint,
  parseBlueprintAuto,
  parseBlueprintLuaDsl,
  parseBlueprintYaml,
  renderPreviewHtml,
  serializeBlueprint,
  validateBlueprint,
  type PackCatalog,
} from './index.js';

const MOCK_CATALOG: PackCatalog = {
  icons: {
    'item/iron-plate': { class: 'fui-icon-item-iron-plate', file: 'icons/item/iron-plate.png', w: 64, h: 64 },
    'item/copper-plate': { class: 'fui-icon-item-copper-plate', file: 'icons/item/copper-plate.png', w: 64, h: 64 },
    'utility/close': { class: 'fui-icon-utility-close', file: 'icons/utility/close.png', w: 32, h: 32 },
  },
  styles: {
    frame: { type: 'frame_style', status: 'full' },
    inside_shallow_frame: { type: 'frame_style', status: 'full' },
    horizontal_flow: { type: 'horizontal_flow_style', status: 'full' },
    vertical_flow: { type: 'vertical_flow_style', status: 'full' },
    table: { type: 'table_style', status: 'full' },
    button: { type: 'button_style', status: 'full' },
    confirm_button: { type: 'button_style', status: 'full' },
    slot_button: { type: 'button_style', status: 'full' },
    label: { type: 'label_style', status: 'full' },
    progressbar: { type: 'progressbar_style', status: 'full' },
    tabbed_pane: { type: 'tabbed_pane_style', status: 'full' },
    tab: { type: 'tab_style', status: 'full' },
  },
};

describe('parseBlueprint', () => {
  it('parses custom styles, nested elements, comments, self-closing tags, and text captions', () => {
    const src = `
      <!-- Sample UI -->
      <fui-style name="market_card" type="frame_style" parent="inside_shallow_frame" padding="8" font_color="255, 210, 120" />
      <fui-frame name="window" direction="vertical" caption="Market">
        <fui-flow direction="horizontal" style="market_card">
          <fui-sprite-button name="item_btn" sprite="item/iron-plate" number="50" tooltip="Iron &amp; Steel" />
          <fui-label>Iron &lt;Plate&gt;</fui-label>
          <fui-line direction="vertical" />
          <fui-button name="confirm" style="confirm_button">Accept</fui-button>
        </fui-flow>
      </fui-frame>
    `;
    const doc = parseBlueprint(src);
    expect(doc.diagnostics).toEqual([]);
    expect(doc.styles).toHaveLength(1);
    expect(doc.styles[0]).toMatchObject({
      name: 'market_card',
      type: 'frame_style',
      parent: 'inside_shallow_frame',
      properties: { padding: 8, font_color: [255, 210, 120] },
    });
    expect(doc.roots).toHaveLength(1);
    const frame = doc.roots[0]!;
    expect(frame.type).toBe('frame');
    expect(frame.name).toBe('window');
    expect(frame.caption).toBe('Market');
    const flow = frame.children[0]!;
    expect(flow.children.map((c) => c.type)).toEqual(['sprite-button', 'label', 'line', 'button']);
    expect(flow.children[0]!.tooltip).toBe('Iron & Steel');
    expect(flow.children[1]!.caption).toBe('Iron <Plate>');
    expect(flow.children[3]!.caption).toBe('Accept');
  });

  it('reports line-accurate errors for unsupported tags, mismatched closing tags, and misplaced tabs', () => {
    const src = [
      '<fui-frame>',
      '  <div>invalid html</div>',
      '  <fui-tab>Orphan tab</fui-tab>',
      '</fui-flow>',
    ].join('\n');
    const doc = parseBlueprint(src);
    expect(doc.diagnostics.some((d) => d.line === 2 && d.message.includes('Unsupported tag <div>'))).toBe(true);
    expect(doc.diagnostics.some((d) => d.line === 3 && d.message.includes('<fui-tab> must be a direct child'))).toBe(true);
    expect(doc.diagnostics.some((d) => d.line === 4 && d.message.includes('Mismatched closing </fui-flow>'))).toBe(true);
  });
});

describe('validateBlueprint', () => {
  it('validates gui-style properties against style-types and checks sprites and styles against pack catalog', () => {
    const src = `
      <fui-style name="bad_btn" type="button_style" parent="button" single_line="true" made_up_prop="10" padding="not-a-num" />
      <fui-frame direction="vertical">
        <fui-button style="missing_style">Go</fui-button>
        <fui-sprite-button sprite="item/missing-icon" />
        <fui-table>
          <fui-label>Cell</fui-label>
        </fui-table>
        <fui-tabbed-pane>
          <fui-label>Not a tab</fui-label>
        </fui-tabbed-pane>
      </fui-frame>
    `;
    const doc = parseBlueprint(src);
    const diags = validateBlueprint(doc, MOCK_CATALOG);
    expect(diags.some((d) => d.severity === 'warning' && d.message.includes('Unknown gui-style property "made_up_prop"'))).toBe(true);
    expect(diags.some((d) => d.severity === 'error' && d.message.includes('Invalid value for button_style.padding'))).toBe(true);
    expect(diags.some((d) => d.severity === 'warning' && d.message.includes('Style "missing_style"'))).toBe(true);
    expect(diags.some((d) => d.severity === 'warning' && d.message.includes('Sprite "item/missing-icon"'))).toBe(true);
    expect(diags.some((d) => d.severity === 'warning' && d.message.includes('<fui-table> should specify column-count'))).toBe(true);
    expect(diags.some((d) => d.severity === 'error' && d.message.includes('<fui-tabbed-pane> children must be <fui-tab>'))).toBe(true);
  });

  it('flags mismatched element/style types and passes clean blueprints', () => {
    const clean = `
      <fui-style name="card_flow" type="horizontal_flow_style" parent="horizontal_flow" horizontal_spacing="6" />
      <fui-frame direction="vertical" caption="Clean">
        <fui-flow direction="horizontal" style="card_flow">
          <fui-sprite-button sprite="item/iron-plate" number="5" />
          <fui-button style="confirm_button">OK</fui-button>
        </fui-flow>
      </fui-frame>
    `;
    const cleanDoc = parseBlueprint(clean);
    expect(cleanDoc.diagnostics).toEqual([]);
    expect(validateBlueprint(cleanDoc, MOCK_CATALOG)).toEqual([]);

    const mismatch = parseBlueprint('<fui-label style="confirm_button">Oops</fui-label>');
    const diags = validateBlueprint(mismatch, MOCK_CATALOG);
    expect(diags).toHaveLength(1);
    expect(diags[0]!.message).toContain('has type "button_style"');
  });
});

describe('emitControlLua and emitDataLua', () => {
  it('generates clean control.lua with refs, tags, post-add properties, and tabbed-pane add_tab calls', () => {
    const src = `
      <fui-style name="offer_card" type="frame_style" parent="inside_shallow_frame" padding="10" font_color="[1, 0.9, 0.7]" />
      <fui-frame name="market_root" direction="vertical" caption="Trade">
        <fui-tabbed-pane name="tabs">
          <fui-tab caption="Offers">
            <fui-table name="grid" column-count="2">
              <fui-sprite-button name="slot" sprite="item/iron-plate" number="20" tags='{"item":"iron-plate"}' />
              <fui-button name="buy_btn" style="confirm_button" enabled="false" caption="Buy &quot;Now&quot;" />
            </fui-table>
          </fui-tab>
          <fui-tab caption="EmptyTab">
            <fui-label>A</fui-label>
            <fui-label>B</fui-label>
          </fui-tab>
        </fui-tabbed-pane>
      </fui-frame>
    `;
    const doc = parseBlueprint(src);
    const control = emitControlLua(doc, { fnName: 'create_trade_ui' });
    expect(control).toContain('function M.create_trade_ui(parent)');
    expect(control).toContain('refs.market_root = market_root_1');
    expect(control).toContain('type = "table", name = "grid", column_count = 2');
    expect(control).toContain('type = "sprite-button"');
    expect(control).toContain('tags = { item = "iron-plate" }');
    expect(control).toContain('caption = "Buy \\"Now\\""');
    expect(control).toContain('buy_btn_6.enabled = false');
    expect(control).toContain('tabs_2.add_tab(tab_3, grid_4)');
    expect(control).toContain('local tab_content_8 = tabs_2.add{ type = "flow", direction = "vertical" }');
    expect(control).toContain('tabs_2.add_tab(tab_7, tab_content_8)');
    expect(control).toContain('return { root = market_root_1, refs = refs }');

    const data = emitDataLua(doc);
    expect(data).toContain('local styles = data.raw["gui-style"].default');
    expect(data).toContain('styles["offer_card"] = {');
    expect(data).toContain('type = "frame_style"');
    expect(data).toContain('parent = "inside_shallow_frame"');
    expect(data).toContain('padding = 10');
    expect(data).toContain('font_color = { 1, 0.9, 0.7 }');
  });
});

describe('renderPreviewHtml and collectSprites', () => {
  it('renders kit.css-compatible markup, inherits parent classes for custom styles, and collects sprites', () => {
    const src = `
      <fui-style name="my_card" type="frame_style" parent="inside_shallow_frame" padding="8" minimal_width="220" />
      <fui-frame name="win" direction="vertical" caption="Monitor">
        <fui-flow direction="horizontal" style="my_card">
          <fui-sprite-button sprite="item/iron-plate" hovered-sprite="item/copper-plate" number="42" />
          <fui-progressbar value="0.65" />
          <fui-table column-count="2">
            <fui-label>A</fui-label>
            <fui-button preview-state="hovered">Go</fui-button>
          </fui-table>
        </fui-flow>
      </fui-frame>
    `;
    const doc = parseBlueprint(src);
    expect(collectSprites(doc)).toEqual(['item/copper-plate', 'item/iron-plate']);
    const { html, customCss } = renderPreviewHtml(doc, MOCK_CATALOG);
    expect(html).toContain('<div class="fui-header"><span class="fui-title">Monitor</span><span class="fui-header-filler" data-fui-drag-handle></span></div>');
    expect(html).toContain('class="inside_shallow_frame my_card"');
    expect(html).toContain('data-direction="horizontal"');
    expect(html).toContain('fui-icon-item-iron-plate');
    expect(html).toContain('data-fui-sprite="item/iron-plate"');
    expect(html).toContain('<span class="fui-count">42</span>');
    expect(html).toContain('style="--fui-value:0.65"');
    expect(html).toContain('style="--fui-columns:2"');
    expect(html).toContain('class="button hovered"');
    expect(customCss).toContain('.my_card{padding:8px;min-width:220px}');
  });

  it('compiles custom style alignments and stretching into CSS matching kit.css', () => {
    const css = compileCustomStylesCss([
      {
        name: 'row_fill',
        type: 'horizontal_flow_style',
        properties: { horizontal_spacing: 6, horizontal_align: 'right', horizontally_stretchable: 'on' },
        line: 1,
      },
    ]);
    expect(css).toContain('.row_fill{column-gap:6px;justify-content:flex-end;flex-grow:var(--fui-row,0);align-self:var(--fui-h-cross,auto)}');
  });

  it('renders custom Factorio controls for dropdown, checkbox, and slider instead of native OS popups', () => {
    const doc = parseBlueprint(`
      <fui-frame direction="vertical">
        <fui-checkbox state="true">Active</fui-checkbox>
        <fui-drop-down items='["High","Normal","Low"]' selected-index="2" />
        <fui-slider minimum-value="0" maximum-value="100" value="75" />
      </fui-frame>
    `);
    const { html } = renderPreviewHtml(doc);
    expect(html).toContain('role="checkbox"');
    expect(html).toContain('class="checkbox fui-check-row selected"');
    expect(html).toContain('<span class="fui-check-box"></span>');
    expect(html).toContain('data-fui-dropdown');
    expect(html).toContain('data-fui-dropdown-popup hidden');
    expect(html).toContain('<span class="fui-dropdown-value">Normal</span>');
    expect(html).not.toContain('<select');
    expect(html).toContain('data-fui-slider data-min="0" data-max="100" style="--fui-value:0.75"');
    expect(html).toContain('<div class="fui-slider-track" data-fui-slider-track>');
    expect(html).toContain('<div class="fui-slider-thumb" data-fui-slider-thumb></div>');
  });

  it('emits drag-handle attributes on frames and draggable spaces and slider step bounds', () => {
    const doc = parseBlueprint(`
      <fui-style name="footer_grip" type="empty_widget_style" parent="draggable_space" horizontally_stretchable="on" />
      <fui-frame direction="vertical" caption="Draggable">
        <fui-slider minimum-value="10" maximum-value="50" value-step="5" value="25" />
        <fui-flow direction="horizontal">
          <fui-empty-widget style="draggable_space" />
          <fui-empty-widget style="footer_grip" />
          <fui-empty-widget />
        </fui-flow>
      </fui-frame>
    `);
    const { html } = renderPreviewHtml(doc);
    expect(html).toContain('class="frame" data-fui-frame');
    expect(html).toContain('<span class="fui-header-filler" data-fui-drag-handle></span>');
    expect(html).toContain('<div class="draggable_space fui-empty" data-fui-drag-handle');
    expect(html).toContain('<div class="draggable_space footer_grip fui-empty" data-fui-drag-handle');
    expect(html).toContain('<div class="empty_widget fui-empty"');
    expect(html).toContain('data-fui-slider data-min="10" data-max="50" data-step="5"');
  });

  it('supports Factorio 2.0 primitives (choose-elem-button, switch, list-box), rich-text, and flib_gui codegen', () => {
    const doc = parseBlueprint(`
      <fui-frame name="f2" direction="vertical" caption="[img=item/iron-plate] [color=#ffe6c0]Filter[/color]">
        <fui-choose-elem-button name="pick" elem-type="item" elem-value="electronic-circuit" />
        <fui-switch name="mode" switch-state="right" allow-none-state="true" left-label-caption="Off" right-label-caption="[color=green]On[/color]" />
        <fui-list-box name="stops" items='["[item=iron-plate] Iron","[item=copper-plate] Copper"]' selected-index="2" />
      </fui-frame>
    `);
    expect(doc.diagnostics).toEqual([]);
    expect(collectSprites(doc)).toEqual(['item/copper-plate', 'item/electronic-circuit', 'item/iron-plate']);

    const { html } = renderPreviewHtml(doc);
    expect(html).toContain('fui-rt-icon fui-icon fui-icon-item-iron-plate');
    expect(html).toContain('style="color:#ffe6c0"');
    expect(html).toContain('data-fui-elem-type="item"');
    expect(html).toContain('data-fui-switch data-switch-state="right" data-allow-none="true"');
    expect(html).toContain('data-fui-listbox');
    expect(html).toContain('class="fui-listbox-item selected" data-fui-listbox-item="1"');

    const flibLua = emitControlLua(doc, { fnName: 'make_filter', format: 'flib' });
    expect(flibLua).toContain('local flib_gui = require("__flib__.gui")');
    expect(flibLua).toContain('flib_gui.add(parent,');
    expect(flibLua).toContain('type = "choose-elem-button"');
    expect(flibLua).toContain('elem_type = "item"');
    expect(flibLua).toContain('item = "electronic-circuit"');
    expect(flibLua).toContain('type = "switch"');
    expect(flibLua).toContain('type = "list-box"');

    const roundTripped = parseBlueprintAuto(serializeBlueprint(doc, 'yaml'), 'yaml');
    expect(roundTripped.diagnostics).toEqual([]);
    expect(roundTripped.roots[0]!.children.map((c) => c.type)).toEqual(['choose-elem-button', 'switch', 'list-box']);
  });

  it('emits data-fui-path and data-fui-name only when emitPaths is enabled', () => {
    const doc = parseBlueprint(`
      <fui-frame name="root_win" direction="vertical">
        <fui-button name="go_btn">Go</fui-button>
      </fui-frame>
    `);
    const plain = renderPreviewHtml(doc).html;
    expect(plain).not.toContain('data-fui-path');

    const withPaths = renderPreviewHtml(doc, undefined, { emitPaths: true }).html;
    expect(withPaths).toContain('data-fui-path="0" data-fui-name="root_win"');
    expect(withPaths).toContain('data-fui-path="0.0" data-fui-name="go_btn"');
  });

  it('blocks CSS injection in custom label_style alignment and escapes HTML/quotes', () => {
    const css = compileCustomStylesCss([
      {
        name: 'evil_lbl',
        type: 'label_style',
        properties: { horizontal_align: 'center} body{background:red}' },
        line: 1,
      },
    ]);
    expect(css).not.toContain('body{background:red}');
    expect(css).not.toContain('text-align:');

    const doc = parseBlueprint(`<fui-label tooltip="x' onclick='alert(1)">&lt;img src=x onerror=alert(1)&gt;</fui-label>`);
    const { html } = renderPreviewHtml(doc);
    expect(html).not.toContain('<img');
    expect(html).toContain('&#39;');
  });

  it('round-trips HTML -> YAML -> flib_gui Lua DSL -> HTML with identical Lua output', () => {
    const srcHtml = `
      <fui-style name="offer_card" type="frame_style" parent="inside_shallow_frame" padding="10" />
      <fui-frame name="win" direction="vertical" caption="Trade Hub">
        <fui-flow direction="horizontal">
          <fui-sprite-button name="icon" sprite="item/iron-plate" number="40" />
          <fui-button name="go" style="confirm_button" tags='{"action":"go"}'>Accept</fui-button>
        </fui-flow>
      </fui-frame>
    `;

    const docHtml = parseBlueprint(srcHtml);
    expect(docHtml.diagnostics).toEqual([]);
    const baseControl = emitControlLua(docHtml);
    const baseData = emitDataLua(docHtml);

    const yamlText = serializeBlueprint(docHtml, 'yaml');
    expect(detectBlueprintFormat(yamlText)).toBe('yaml');
    const docYaml = parseBlueprintYaml(yamlText);
    expect(docYaml.diagnostics).toEqual([]);
    expect(emitControlLua(docYaml)).toBe(baseControl);
    expect(emitDataLua(docYaml)).toBe(baseData);

    const luaText = serializeBlueprint(docYaml, 'lua');
    expect(detectBlueprintFormat(luaText)).toBe('lua');
    const docLua = parseBlueprintLuaDsl(luaText);
    expect(docLua.diagnostics).toEqual([]);
    expect(emitControlLua(docLua)).toBe(baseControl);
    expect(emitDataLua(docLua)).toBe(baseData);

    const htmlAgain = serializeBlueprint(docLua, 'html');
    expect(detectBlueprintFormat(htmlAgain)).toBe('html');
    const docHtml2 = parseBlueprintAuto(htmlAgain);
    expect(docHtml2.diagnostics).toEqual([]);
    expect(emitControlLua(docHtml2)).toBe(baseControl);
    expect(emitDataLua(docHtml2)).toBe(baseData);
  });

  it('parses flib_gui positional children and reports accurate line diagnostics in YAML and Lua DSL', () => {
    const flibLua = `
      -- flib_gui style table with positional children
      return {
        type = "frame",
        name = "root_win",
        caption = "Flib Window",
        {
          type = "flow",
          direction = "horizontal",
          { type = "sprite-button", sprite = "item/iron-plate", number = 50 },
          { type = "button", style = "confirm_button", caption = "OK" },
        },
      }
    `;
    const doc = parseBlueprintLuaDsl(flibLua);
    expect(doc.diagnostics).toEqual([]);
    expect(doc.roots).toHaveLength(1);
    expect(doc.roots[0]!.children[0]!.children).toHaveLength(2);
    expect(doc.roots[0]!.children[0]!.children[0]!.sprite).toBe('item/iron-plate');
    expect(doc.roots[0]!.children[0]!.children[1]!.caption).toBe('OK');

    const badYaml = 'type: unknown_widget\ncaption: Oops\n';
    const badDoc = parseBlueprintYaml(badYaml);
    expect(badDoc.diagnostics.length).toBeGreaterThan(0);
    expect(badDoc.diagnostics[0]!.line).toBe(1);
  });

  it('normalizes Factorio 0..255 and 0..1 colours consistently across all channels', async () => {
    const { cssColourFromValue, toRgba } = await import('./colour.js');
    expect(cssColourFromValue({ r: 255, g: 0, b: 0, a: 1 })).toBe('rgb(255 0 0 / 0.004)');
    expect(cssColourFromValue({ r: 255, g: 128, b: 0 })).toBe('rgb(255 128 0)');
    expect(cssColourFromValue({ r: 1, g: 0.5, b: 0, a: 0.5 })).toBe('rgb(255 128 0 / 0.5)');
    expect(toRgba([300, -10, 0, 255])).toEqual([1, 0, 0, 1]);
  });
});
