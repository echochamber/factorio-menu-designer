import { describe, expect, it } from 'vitest';
import { parseBlueprint } from '@echochamber/factorio-menu-designer';
import {
  FACTORIO_DOCS,
  ICON_PREFIX_ABBREV,
  MemoryStorageAdapter,
  PAGE_SIZE,
  SAMPLES,
  abbreviateIconPath,
  applySpriteToElement,
  applyStyleDefProp,
  applyStyleToElement,
  availableSpriteTabs,
  buildSpriteCatalog,
  diffLines,
  findElementAtCursor,
  findEnumPropAtCursor,
  findExtraSpriteAttrAtCursor,
  findRichTextCursorContext,
  findStyleDefAtCursor,
  formatIconCategoryLabel,
  formatLua,
  formatMarkup,
  fuzzyScore,
  fuzzyScoreAny,
  groupSpritesForTab,
  highlightLuaToHtml,
  isEditableEventTarget,
  isHostToWorkbenchMessage,
  isStyleCompatibleWithSelection,
  isStylePreviewMeaningful,
  isWorkbenchToHostMessage,
  lookupFactorioDoc,
  nextScale,
  paginate,
  renderDiffHtml,
  renderStyleSwatchHtml,
  resolveSlashSearchTarget,
  searchFactorioDocs,
  searchSpriteCatalog,
  tabIdForSprite,
} from './index.js';

describe('picker utilities: abbreviations, fuzzy search, pagination, scale, and cursor style edits', () => {
  it('abbreviates every Factorio icon prefix to a unique single letter', () => {
    const letters = Object.values(ICON_PREFIX_ABBREV);
    expect(new Set(letters).size).toBe(letters.length);

    expect(abbreviateIconPath('entity/assembling-machine-1')).toBe('e/assembling-machine-1');
    expect(abbreviateIconPath('utility/close')).toBe('u/close');
    expect(abbreviateIconPath('technology/automation')).toBe('t/automation');
    expect(abbreviateIconPath('virtual-signal/signal-A')).toBe('v/signal-A');
    expect(abbreviateIconPath('item/iron-plate')).toBe('i/iron-plate');
    expect(abbreviateIconPath('item-group/logistics')).toBe('g/logistics');
    expect(abbreviateIconPath('tile/concrete')).toBe('l/concrete');
    expect(abbreviateIconPath('custom-cat/foo')).toBe('c/foo');
    expect(abbreviateIconPath('bare-sprite')).toBe('bare-sprite');
    expect(formatIconCategoryLabel('item-group', 12)).toBe('g/ item-group (12)');
  });

  it('ranks closer fuzzy matches higher and supports abbreviated and multi-token queries', () => {
    const exact = fuzzyScore('confirm_button', 'confirm_button');
    const prefix = fuzzyScore('confirm', 'confirm_button');
    const subseq = fuzzyScore('cfmbtn', 'confirm_button');
    const miss = fuzzyScore('xyz', 'confirm_button');

    expect(exact).not.toBeNull();
    expect(prefix).not.toBeNull();
    expect(subseq).not.toBeNull();
    expect(miss).toBeNull();
    expect(exact!).toBeGreaterThan(prefix!);
    expect(prefix!).toBeGreaterThan(subseq!);

    expect(fuzzyScore('e/ assm 1', 'e/assembling-machine-1')).not.toBeNull();
    expect(fuzzyScoreAny('u/cls', ['u/close', 'utility/close'])).not.toBeNull();
  });

  it('paginates collections larger than 300 items and clamps out-of-range pages', () => {
    const items = Array.from({ length: 650 }, (_, i) => `item-${i + 1}`);
    const p1 = paginate(items, 1, PAGE_SIZE);
    expect(p1).toMatchObject({ page: 1, totalPages: 3, total: 650, start: 1, end: 300 });
    expect(p1.items).toHaveLength(300);

    const p3 = paginate(items, 99, PAGE_SIZE);
    expect(p3).toMatchObject({ page: 3, totalPages: 3, total: 650, start: 601, end: 650 });
    expect(p3.items).toHaveLength(50);

    const empty = paginate([], 2, PAGE_SIZE);
    expect(empty).toMatchObject({ page: 1, totalPages: 1, total: 0, start: 0, end: 0 });
  });

  it('cycles preview scale through 1 -> 1.5 -> 2 -> 1', () => {
    expect(nextScale(1)).toBe(1.5);
    expect(nextScale(1.5)).toBe(2);
    expect(nextScale(2)).toBe(1);
    expect(nextScale(3)).toBe(1);
  });

  it('detects the innermost <fui-*> element at cursor and applies or replaces style cleanly', () => {
    const doc = [
      '<fui-frame caption="Hub">',
      '  <fui-flow direction="horizontal">',
      '    <fui-button style="red_button">Cancel</fui-button>',
      '    <fui-button>Confirm</fui-button>',
      '    <fui-sprite-button sprite="item/iron-plate" />',
      '  </fui-flow>',
      '</fui-frame>',
    ].join('\n');

    const cancelIdx = doc.indexOf('Cancel');
    const selCancel = findElementAtCursor(doc, cancelIdx);
    expect(selCancel?.tag).toBe('fui-button');
    expect(selCancel?.currentStyle).toBe('red_button');
    expect(selCancel?.effectiveStyle).toBe('red_button');
    expect(isStyleCompatibleWithSelection(selCancel!, 'button_style')).toBe(true);
    expect(isStyleCompatibleWithSelection(selCancel!, 'frame_style')).toBe(false);

    const replaced = applyStyleToElement(doc, selCancel!, 'confirm_button');
    expect(replaced.nextSource).toContain('<fui-button style="confirm_button">Cancel</fui-button>');

    const confirmIdx = doc.indexOf('Confirm');
    const selConfirm = findElementAtCursor(doc, confirmIdx);
    expect(selConfirm?.tag).toBe('fui-button');
    expect(selConfirm?.currentStyle).toBeNull();
    expect(selConfirm?.effectiveStyle).toBe('button');

    const inserted = applyStyleToElement(doc, selConfirm!, 'green_button');
    expect(inserted.nextSource).toContain('<fui-button style="green_button">Confirm</fui-button>');
    expect(findElementAtCursor(inserted.nextSource, inserted.nextCursor)?.currentStyle).toBe('green_button');

    const spriteIdx = doc.indexOf('iron-plate');
    const selSprite = findElementAtCursor(doc, spriteIdx);
    expect(selSprite?.tag).toBe('fui-sprite-button');
    expect(selSprite?.supportsSprite).toBe(true);
    expect(selSprite?.currentSprite).toBe('item/iron-plate');
    expect(selCancel?.supportsSprite).toBe(false);

    const spriteStyled = applyStyleToElement(doc, selSprite!, 'slot_sized_button');
    expect(spriteStyled.nextSource).toContain('<fui-sprite-button sprite="item/iron-plate" style="slot_sized_button" />');

    const spriteSwapped = applySpriteToElement(doc, selSprite!, 'item/copper-plate');
    expect(spriteSwapped.nextSource).toContain('<fui-sprite-button sprite="item/copper-plate" />');

    const bareSpriteDoc = '<fui-sprite style="icon" />';
    const bareSel = findElementAtCursor(bareSpriteDoc, 4)!;
    expect(bareSel.supportsSprite).toBe(true);
    expect(bareSel.currentSprite).toBeNull();
    expect(applySpriteToElement(bareSpriteDoc, bareSel, 'utility/close').nextSource).toBe(
      '<fui-sprite style="icon" sprite="utility/close" />',
    );

    const flowIdx = doc.indexOf('horizontal');
    const selFlow = findElementAtCursor(doc, flowIdx);
    expect(selFlow?.tag).toBe('fui-flow');
    expect(isStyleCompatibleWithSelection(selFlow!, 'horizontal_flow_style')).toBe(true);
    expect(isStyleCompatibleWithSelection(selFlow!, 'vertical_flow_style')).toBe(false);
  });

  it('detects <fui-style>, enum attributes, extra sprites, and rich-text cursor contexts', () => {
    const styleSrc = '<fui-style name="card" type="frame_style" parent="inside_shallow_frame" />';
    const def = findStyleDefAtCursor(styleSrc, styleSrc.indexOf('card'))!;
    expect(def.styleType).toBe('frame_style');
    expect(def.parentValue).toBe('inside_shallow_frame');
    expect(applyStyleDefProp(styleSrc, def, 'font', def.fontValueStart, def.fontValueEnd, 'heading-2').nextSource).toContain(
      'font="heading-2"',
    );

    const btnSrc = '<fui-button caption="Build [item=iron-plate]" direction="vertical" hovered-sprite="item/copper-plate" />';
    expect(findEnumPropAtCursor(btnSrc, btnSrc.indexOf('vertical'), 'html')?.options).toEqual(['horizontal', 'vertical']);
    expect(findExtraSpriteAttrAtCursor(btnSrc, btnSrc.indexOf('copper-plate'))?.attrName).toBe('hovered-sprite');
    expect(findRichTextCursorContext(btnSrc, btnSrc.indexOf('Build') + 5)).not.toBeNull();
  });
});

describe('formatMarkup, formatLua, and highlightLuaToHtml', () => {
  it('formats messy blueprint markup into 2-space indented tags while preserving single-quoted JSON tags', () => {
    const messy = `<fui-style  name="card"   type="frame_style"  parent="inside_shallow_frame" />
<fui-frame   caption="Demo" direction="vertical"><fui-flow direction="horizontal">
    <fui-button style="confirm_button" tags='{"action":"go"}'>  Accept  </fui-button>
<fui-sprite-button  sprite="item/iron-plate"   number="10"/></fui-flow></fui-frame>`;

    const formatted = formatMarkup(messy);
    expect(formatted).toBe([
      '<fui-style name="card" type="frame_style" parent="inside_shallow_frame" />',
      '',
      '<fui-frame caption="Demo" direction="vertical">',
      '  <fui-flow direction="horizontal">',
      `    <fui-button style="confirm_button" tags='{"action":"go"}'>Accept</fui-button>`,
      '    <fui-sprite-button sprite="item/iron-plate" number="10" />',
      '  </fui-flow>',
      '</fui-frame>',
    ].join('\n'));

    for (const s of SAMPLES) {
      const once = formatMarkup(s.source);
      expect(formatMarkup(once)).toBe(once);
    }
  });

  it('formats Lua blocks, elseif chains, nested tables, and ignores keywords inside strings and comments', () => {
    const messy = `local function demo(x)
if x > 1 then
local t = {
a = "if then end do", -- comment with end
b = 2,
}
elseif x == 0 then
print("zero")
else
print("neg")
end
end`;
    const formatted = formatLua(messy);
    expect(formatted).toBe([
      'local function demo(x)',
      '  if x > 1 then',
      '    local t = {',
      '      a = "if then end do", -- comment with end',
      '      b = 2,',
      '    }',
      '  elseif x == 0 then',
      '    print("zero")',
      '  else',
      '    print("neg")',
      '  end',
      'end',
      '',
    ].join('\n'));
    expect(formatLua(formatted)).toBe(formatted);
  });

  it('syntax-highlights Lua output safely with HTML escaping', () => {
    const html = highlightLuaToHtml('-- <script>\nlocal M = { x = 42, s = "hi" }');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<span class="tok-comment">-- &lt;script&gt;</span>');
    expect(html).toContain('<span class="tok-keyword">local</span>');
    expect(html).toContain('<span class="tok-builtin">M</span>');
    expect(html).toContain('<span class="tok-number">42</span>');
    expect(html).toContain('<span class="tok-string">"hi"</span>');
  });
});

describe('Factorio docs catalog and live side-by-side style swatches', () => {
  it('resolves elements, style types, events, and concepts with official lua-api URLs', () => {
    for (const entry of FACTORIO_DOCS) {
      expect(entry.url.startsWith('https://lua-api.factorio.com/latest/')).toBe(true);
    }
    expect(lookupFactorioDoc('fui-button')?.id).toBe('fui-button');
    expect(lookupFactorioDoc('button_style')?.url).toContain('ButtonStyleSpecification.html');
    expect(lookupFactorioDoc('on_gui_click')?.id).toBe('on_gui_click');
    expect(lookupFactorioDoc('value-step')?.id).toBe('fui-slider');
    expect(lookupFactorioDoc('sprite')?.id).toBe('SpritePath');
    expect(searchFactorioDocs('tabbed').some((e) => e.id === 'fui-tabbed-pane')).toBe(true);
  });

  it('renders current and candidate live style swatches using the selected element content', () => {
    const src = '<fui-frame caption="Hub"><fui-button style="confirm_button">Add to Queue</fui-button></fui-frame>';
    const doc = parseBlueprint(src);
    const sel = findElementAtCursor(src, src.indexOf('Add to Queue'))!;
    const currentHtml = renderStyleSwatchHtml(sel, doc, sel.effectiveStyle, 'button_style');
    const candidateHtml = renderStyleSwatchHtml(sel, doc, 'red_button', 'button_style');

    expect(currentHtml).toContain('class="confirm_button"');
    expect(currentHtml).toContain('Add to Queue');
    expect(candidateHtml).toContain('class="red_button"');
    expect(candidateHtml).toContain('Add to Queue');

    expect(isStylePreviewMeaningful('button_style', 'full')).toBe(true);
    expect(isStylePreviewMeaningful('frame_style', 'full')).toBe(true);
    expect(isStylePreviewMeaningful('label_style', 'full')).toBe(true);
    expect(isStylePreviewMeaningful('dropdown_style', 'partial')).toBe(true);
    expect(isStylePreviewMeaningful('button_style', 'no-adapter')).toBe(false);
    expect(isStylePreviewMeaningful('flow_style', 'full')).toBe(false);
    expect(isStylePreviewMeaningful('horizontal_flow_style', 'full')).toBe(false);
    expect(isStylePreviewMeaningful('vertical_flow_style', 'full')).toBe(false);
    expect(isStylePreviewMeaningful('table_style', 'full')).toBe(false);
    expect(isStylePreviewMeaningful('scroll_pane_style', 'full')).toBe(false);
    expect(isStylePreviewMeaningful('empty_widget_style', 'full')).toBe(false);
    expect(isStylePreviewMeaningful('image_style', 'full')).toBe(false);
  });

  it('organizes sprites into Factorio-like tabs, subgroups, quality order, and fuzzy search', () => {
    const icon = { class: 'fui-icon-x', w: 64, h: 64 };
    const catalog = buildSpriteCatalog({
      'item/transport-belt': icon,
      'item/assembling-machine-2': icon,
      'item/iron-plate': icon,
      'item/laser-turret': icon,
      'item/space-platform-foundation': icon,
      'entity/accumulator': icon,
      'entity/accumulator-remnants': icon,
      'entity/accumulator-explosion': icon,
      'virtual-signal/signal-everything': icon,
      'virtual-signal/signal-5': icon,
      'virtual-signal/signal-A': icon,
      'virtual-signal/signal-red': icon,
      'virtual-signal/down-arrow': icon,
      'quality/legendary': icon,
      'quality/normal': icon,
      'quality/rare': icon,
      'space-location/nauvis': icon,
      'utility/close': icon,
    });

    expect(tabIdForSprite('item/iron-plate')).toBe('items');
    expect(tabIdForSprite('virtual-signal/signal-A')).toBe('signals');
    expect(tabIdForSprite('space-location/nauvis')).toBe('space-quality');
    expect(tabIdForSprite('quality/legendary')).toBe('space-quality');
    expect(tabIdForSprite('utility/close')).toBe('utility');

    const tabs = availableSpriteTabs(catalog);
    expect(tabs.map((t) => t.tab.id)).toEqual(['items', 'entities', 'signals', 'space-quality', 'utility']);

    const itemGroups = groupSpritesForTab(catalog, 'items');
    expect(itemGroups.map((g) => g.id)).toEqual(['logistics', 'production', 'intermediates', 'space', 'combat']);

    const entityGroups = groupSpritesForTab(catalog, 'entities');
    expect(entityGroups[0]!.id).toBe('production');
    expect(entityGroups[entityGroups.length - 1]!.id).toBe('remnants');
    expect(entityGroups[entityGroups.length - 1]!.items.map((i) => i.name)).toEqual([
      'entity/accumulator-explosion',
      'entity/accumulator-remnants',
    ]);

    const signalGroups = groupSpritesForTab(catalog, 'signals');
    expect(signalGroups.map((g) => g.id)).toEqual(['special', 'numbers', 'letters', 'colors', 'shapes']);

    const sqGroups = groupSpritesForTab(catalog, 'space-quality');
    expect(sqGroups[0]!.items.map((i) => i.shortName)).toEqual(['normal', 'rare', 'legendary']);

    const searched = searchSpriteCatalog(catalog, 'u/cls');
    expect(searched[0]?.name).toBe('utility/close');
  });

  it('resolves slash-to-search priority with foreground modals/popovers beating background tabs', () => {
    expect(
      resolveSlashSearchTarget([
        { active: true, priority: 90, target: 'docs' },
        { active: true, priority: 75, target: 'style-popover' },
        { active: true, priority: 10, target: 'icons-tab' },
      ]),
    ).toBe('docs');

    expect(
      resolveSlashSearchTarget([
        { active: false, priority: 90, target: 'docs' },
        { active: true, priority: 75, target: 'sprite-popover' },
        { active: true, priority: 10, target: 'styles-tab' },
      ]),
    ).toBe('sprite-popover');

    expect(
      resolveSlashSearchTarget([
        { active: false, priority: 90, target: 'docs' },
        { active: false, priority: 75, target: 'style-popover' },
        { active: true, priority: 10, target: 'icons-tab' },
      ]),
    ).toBe('icons-tab');

    expect(resolveSlashSearchTarget([{ active: false, priority: 10, target: 'icons-tab' }])).toBeNull();
    expect(isEditableEventTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableEventTarget({ tagName: 'BUTTON' })).toBe(false);
  });

  it('detects and edits elements, styles, and sprites at cursor in YAML and flib_gui Lua DSL', () => {
    const yamlSrc = [
      'type: frame',
      'caption: Hub',
      'children:',
      '  - type: sprite-button',
      '    sprite: item/iron-plate',
      '  - type: button',
      '    style: confirm_button',
      '    caption: Go',
    ].join('\n');

    const selYamlSprite = findElementAtCursor(yamlSrc, yamlSrc.indexOf('iron-plate'), 'yaml')!;
    expect(selYamlSprite.elementType).toBe('sprite-button');
    expect(selYamlSprite.supportsSprite).toBe(true);
    expect(selYamlSprite.currentSprite).toBe('item/iron-plate');
    expect(applySpriteToElement(yamlSrc, selYamlSprite, 'item/steel-plate').nextSource).toContain('sprite: item/steel-plate');
    expect(applyStyleToElement(yamlSrc, selYamlSprite, 'yellow_slot_button').nextSource).toContain('    style: yellow_slot_button');

    const selYamlBtn = findElementAtCursor(yamlSrc, yamlSrc.indexOf('Go'), 'yaml')!;
    expect(selYamlBtn.elementType).toBe('button');
    expect(selYamlBtn.currentStyle).toBe('confirm_button');
    expect(applyStyleToElement(yamlSrc, selYamlBtn, 'red_button').nextSource).toContain('style: red_button');

    const luaSrc = [
      'return {',
      '  type = "frame",',
      '  children = {',
      '    {',
      '      type = "sprite-button",',
      '      sprite = "item/iron-plate",',
      '    },',
      '    {',
      '      type = "button",',
      '      style = "confirm_button",',
      '      caption = "Accept",',
      '    },',
      '  },',
      '}',
    ].join('\n');

    const selLuaSprite = findElementAtCursor(luaSrc, luaSrc.indexOf('iron-plate'), 'lua')!;
    expect(selLuaSprite.elementType).toBe('sprite-button');
    expect(selLuaSprite.supportsSprite).toBe(true);
    expect(selLuaSprite.currentSprite).toBe('item/iron-plate');
    expect(applySpriteToElement(luaSrc, selLuaSprite, 'item/copper-plate').nextSource).toContain('sprite = "item/copper-plate"');
    expect(applyStyleToElement(luaSrc, selLuaSprite, 'yellow_slot_button').nextSource).toContain('style = "yellow_slot_button",');

    const selLuaBtn = findElementAtCursor(luaSrc, luaSrc.indexOf('Accept'), 'lua')!;
    expect(selLuaBtn.elementType).toBe('button');
    expect(selLuaBtn.currentStyle).toBe('confirm_button');
    expect(applyStyleToElement(luaSrc, selLuaBtn, 'red_button').nextSource).toContain('style = "red_button"');
  });

  it('computes line diffs and renders safe diff HTML for checkpoint comparisons', () => {
    const before = 'local M = {}\n  btn.style = "red_button"\nreturn M';
    const after = 'local M = {}\n  btn.style = "confirm_button"\n  btn.tooltip = "<ok>"\nreturn M';
    const lines = diffLines(before, after);
    expect(lines.filter((l) => l.kind === 'del').map((l) => l.text)).toEqual(['  btn.style = "red_button"']);
    expect(lines.filter((l) => l.kind === 'add').map((l) => l.text)).toEqual([
      '  btn.style = "confirm_button"',
      '  btn.tooltip = "<ok>"',
    ]);
    const rendered = renderDiffHtml(before, after);
    expect(rendered.added).toBe(2);
    expect(rendered.removed).toBe(1);
    expect(rendered.html).toContain('diff-line-add');
    expect(rendered.html).toContain('diff-line-del');
    expect(rendered.html).toContain('&lt;ok&gt;');
  });

  it('validates Host <-> Workbench protocol messages and stores preferences in MemoryStorageAdapter', () => {
    const storage = new MemoryStorageAdapter();
    expect(storage.getItem('k')).toBeNull();
    storage.setItem('k', 'v');
    expect(storage.getItem('k')).toBe('v');
    storage.removeItem('k');
    expect(storage.getItem('k')).toBeNull();

    expect(isHostToWorkbenchMessage({ type: 'doc/sync', source: '<fui-frame />', format: 'html', uri: 'file:///a.fui.html', cursorOffset: 5 })).toBe(true);
    expect(isHostToWorkbenchMessage({ type: 'kit/loaded', baseUri: null, label: 'Wireframe', wasmUri: 'https://vsc/glue.wasm', inlineCss: '.frame{}' })).toBe(true);
    expect(isHostToWorkbenchMessage({ type: 'config/sync', luaEmitFormat: 'flib' })).toBe(true);
    expect(isHostToWorkbenchMessage({ type: 'preview/transientPatch', source: '<fui-frame style="frame" />' })).toBe(true);
    expect(isHostToWorkbenchMessage({ type: 'preview/transientPatch', source: null })).toBe(true);
    expect(isHostToWorkbenchMessage({ type: 'unknown/msg' })).toBe(false);
    expect(isWorkbenchToHostMessage({ type: 'editor/revealLine', line: 12 })).toBe(true);
    expect(isWorkbenchToHostMessage({ type: 'picker/visibilityChanged', kind: 'style' })).toBe(true);
    expect(isWorkbenchToHostMessage({ type: 'picker/closed' })).toBe(true);
    expect(isWorkbenchToHostMessage({ type: 'preview/transientPatch', source: '<fui-frame />' })).toBe(true);
    expect(isWorkbenchToHostMessage({ type: 'checkpoint/requestSave' })).toBe(true);
    expect(isWorkbenchToHostMessage({ type: 'lua/requestDiffInEditor', kind: 'control', fnName: 'build', emitFormat: 'vanilla' })).toBe(true);
    expect(isWorkbenchToHostMessage(null)).toBe(false);
  });
});
