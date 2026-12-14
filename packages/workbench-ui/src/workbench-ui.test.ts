import { describe, expect, it } from 'vitest';
import { emitControlLua, parseBlueprint, parseBlueprintAuto, renderPreviewHtml } from '@echochamber/factorio-menu-designer';
import { SAMPLES } from '@factorio-menu-designer/editor-core';
import {
  FactorioLuaSandbox,
  SAFE_ICON_URL_RE,
  UriBaseAssetProvider,
  WireframeFallbackProvider,
  isSafeRelativeAssetPath,
} from './index.js';

describe('workbench-ui asset providers and security guards', () => {
  it('validates WireframeFallbackProvider manifest and path/URL safety', async () => {
    const provider = new WireframeFallbackProvider();
    const manifest = await provider.loadManifest();
    expect(await provider.loadKitCss()).toContain('.frame');
    expect(manifest.icons['item/iron-plate']).toBeDefined();
    expect(await provider.getIconUrl('item/iron-plate')).toBeNull();

    expect(isSafeRelativeAssetPath('icons/item/iron-plate.png')).toBe(true);
    expect(isSafeRelativeAssetPath('../secret.png')).toBe(false);
    expect(isSafeRelativeAssetPath('/etc/passwd')).toBe(false);
    expect(isSafeRelativeAssetPath('icons\\item.png')).toBe(false);
    expect(isSafeRelativeAssetPath('icons/./item.png')).toBe(false);

    expect(SAFE_ICON_URL_RE.test('blob:http://localhost/123')).toBe(true);
    expect(SAFE_ICON_URL_RE.test('https://file+.vscode-resource.vscode-cdn.net/kit/icons/iron.png')).toBe(true);
    expect(SAFE_ICON_URL_RE.test('vscode-webview-resource://kit/icons/iron.png')).toBe(true);
    expect(SAFE_ICON_URL_RE.test('javascript:alert(1)')).toBe(false);
    expect(SAFE_ICON_URL_RE.test('https://evil.test/a.png")')).toBe(false);
  });

  it('loads kit.css, pack.json, and encoded sprite URLs via UriBaseAssetProvider', async () => {
    const mockFetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/pack.json')) {
        return new Response(
          JSON.stringify({
            icons: {
              'item/iron-plate': { class: 'fui-icon-item-iron-plate', file: 'icons/item/iron(1).png', w: 64, h: 64 },
              'item/traversal': { class: 'fui-icon-bad', file: '../secret.png', w: 64, h: 64 },
            },
            styles: { button: { type: 'button_style', status: 'full' } },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/kit.css')) {
        return new Response('.frame{padding:8px}', { status: 200 });
      }
      return new Response('not found', { status: 404 });
    }) as unknown as typeof fetch;

    const provider = new UriBaseAssetProvider('https://file+.vscode-resource.vscode-cdn.net/ext/kit/', 'VS Code Kit', mockFetch);
    expect(await provider.loadKitCss()).toBe('.frame{padding:8px}');
    const m = await provider.loadManifest();
    expect(m.styles?.button?.type).toBe('button_style');

    const iconUrl = await provider.getIconUrl('item/iron-plate');
    expect(iconUrl).toBe('https://file+.vscode-resource.vscode-cdn.net/ext/kit/icons/item/iron%281%29.png');
    expect(SAFE_ICON_URL_RE.test(iconUrl!)).toBe(true);
    expect(await provider.getIconUrl('item/traversal')).toBeNull();
    expect(await provider.getIconUrl('item/missing')).toBeNull();

    let fetchCalls = 0;
    const countingFetch = (async () => {
      fetchCalls++;
      return new Response('should not fetch', { status: 500 });
    }) as unknown as typeof fetch;
    const preloaded = new UriBaseAssetProvider(
      'https://file+.vscode-resource.vscode-cdn.net/ext/kit/',
      'Preloaded Kit',
      countingFetch,
      {
        kitCss: '.button{color:#fff}',
        manifest: {
          icons: { 'item/iron-plate': { class: 'fui-icon-iron', file: 'icons/item/iron.png', w: 64, h: 64 } },
          styles: { button: { type: 'button_style', status: 'full' } },
        },
      },
    );
    expect(await preloaded.loadKitCss()).toBe('.button{color:#fff}');
    expect((await preloaded.loadManifest()).styles?.button?.type).toBe('button_style');
    expect(await preloaded.getIconUrl('item/iron-plate')).toBe(
      'https://file+.vscode-resource.vscode-cdn.net/ext/kit/icons/item/iron.png',
    );
    expect(fetchCalls).toBe(0);
  });
});

describe('FactorioLuaSandbox in-browser Lua 5.4 runtime', () => {
  it('runs every sample generated control.lua + testLua cleanly and dispatches GUI state mutations', async () => {
    const sandbox = new FactorioLuaSandbox();
    try {
      const offer = SAMPLES.find((s) => s.id === 'trade-offer')!;
      const offerDoc = parseBlueprintAuto(offer.source);
      const res1 = await sandbox.load({
        controlLua: emitControlLua(offerDoc),
        fnName: 'build',
        styles: offerDoc.styles,
        controllerLua: offer.testLua,
      });
      expect(res1.error).toBeNull();
      expect(res1.ok).toBe(true);
      expect(res1.handlerCount).toBe(1);

      const initialHtml = renderPreviewHtml(sandbox.getDocument(), undefined, { emitPaths: true }).html;
      const acceptMatch = /data-fui-path="([^"]+)" data-fui-name="accept_btn"/.exec(initialHtml);
      expect(acceptMatch).not.toBeNull();
      const acceptPath = acceptMatch![1]!;

      const ev1 = sandbox.dispatchEvent('on_gui_click', acceptPath);
      expect(ev1.ok).toBe(true);
      expect(ev1.mutated).toBe(true);
      expect(renderPreviewHtml(sandbox.getDocument()).html).toContain('Circuit Shipment (1x accepted)');

      const ev2 = sandbox.dispatchEvent('on_gui_click', acceptPath);
      expect(ev2.ok).toBe(true);
      const fulfilledHtml = renderPreviewHtml(sandbox.getDocument()).html;
      expect(fulfilledHtml).toContain('Fulfilled');
      expect(fulfilledHtml).toContain('disabled');

      const monitor = SAMPLES.find((s) => s.id === 'production-monitor')!;
      const monDoc = parseBlueprintAuto(monitor.source);
      const res2 = await sandbox.load({
        controlLua: emitControlLua(monDoc),
        fnName: 'build',
        styles: monDoc.styles,
        controllerLua: monitor.testLua,
      });
      expect(res2.ok).toBe(true);
      expect(res2.handlerCount).toBe(4);

      const monHtml = renderPreviewHtml(sandbox.getDocument(), undefined, { emitPaths: true }).html;
      const ddPath = /data-fui-path="([^"]+)" data-fui-name="priority_dd"/.exec(monHtml)![1]!;
      const sliderPath = /data-fui-path="([^"]+)" data-fui-name="threshold_slider"/.exec(monHtml)![1]!;

      sandbox.dispatchEvent('on_gui_selection_state_changed', ddPath, { selectedIndex: 3 });
      expect(renderPreviewHtml(sandbox.getDocument()).html).toContain('Accumulator charge: 28%');

      sandbox.dispatchEvent('on_gui_value_changed', sliderPath, { value: 40 });
      const afterSlider = renderPreviewHtml(sandbox.getDocument()).html;
      expect(afterSlider).toContain('value="1000"');
      expect(afterSlider).toContain('<span class="fui-count">1000</span>');

      const hub = SAMPLES.find((s) => s.id === 'space-platform-logistics')!;
      const hubDoc = parseBlueprintAuto(hub.source);
      const res3 = await sandbox.load({
        controlLua: emitControlLua(hubDoc),
        fnName: 'build',
        styles: hubDoc.styles,
        controllerLua: hub.testLua,
      });
      expect(res3.ok).toBe(true);

      const hubHtml = renderPreviewHtml(sandbox.getDocument(), undefined, { emitPaths: true }).html;
      const pinPath = /data-fui-path="([^"]+)" data-fui-name="ping_circuits"/.exec(hubHtml)![1]!;
      const planetPath = /data-fui-path="([^"]+)" data-fui-name="target_planet"/.exec(hubHtml)![1]!;

      sandbox.dispatchEvent('on_gui_click', pinPath);
      const afterPin = renderPreviewHtml(sandbox.getDocument()).html;
      expect(afterPin).toContain('<span>Pinned</span>');

      sandbox.dispatchEvent('on_gui_selection_state_changed', planetPath, { selectedIndex: 2 });
      const afterPlanet = renderPreviewHtml(sandbox.getDocument()).html;
      expect(afterPlanet).toContain('Nauvis Orbit to Fulgora Orbit');
      expect(afterPlanet).toContain('data-fui-sprite="space-location/fulgora"');

      const planner = SAMPLES.find((s) => s.id === 'assembly-line-planner')!;
      const planDoc = parseBlueprintAuto(planner.source);
      const res4 = await sandbox.load({
        controlLua: emitControlLua(planDoc),
        fnName: 'build',
        styles: planDoc.styles,
        controllerLua: planner.testLua,
      });
      expect(res4.error).toBeNull();
      expect(res4.ok).toBe(true);
      expect(res4.handlerCount).toBe(5);

      const planHtml0 = renderPreviewHtml(sandbox.getDocument(), undefined, { emitPaths: true }).html;
      expect(planHtml0).toContain('Iron plate (60/m)');
      expect(planHtml0).toContain('Copper cable (180/m)');

      const pickBlue = /data-fui-path="([^"]+)" data-fui-name="pick_blue"/.exec(planHtml0)![1]!;
      const qualityDd = /data-fui-path="([^"]+)" data-fui-name="quality_dd"/.exec(planHtml0)![1]!;
      const prodChk = /data-fui-path="([^"]+)" data-fui-name="prod_chk"/.exec(planHtml0)![1]!;
      const addQueueBtn = /data-fui-path="([^"]+)" data-fui-name="add_queue_btn"/.exec(planHtml0)![1]!;

      sandbox.dispatchEvent('on_gui_click', pickBlue);
      sandbox.dispatchEvent('on_gui_selection_state_changed', qualityDd, { selectedIndex: 5 });
      sandbox.dispatchEvent('on_gui_checked_state_changed', prodChk, { state: true });
      const planHtmlBlue = renderPreviewHtml(sandbox.getDocument(), undefined, { emitPaths: true }).html;
      expect(planHtmlBlue).toContain('Processing unit (60 / min)');
      expect(planHtmlBlue).toContain('Sulfuric acid');
      expect(planHtmlBlue).toContain('data-fui-sprite="quality/legendary"');

      sandbox.dispatchEvent('on_gui_click', addQueueBtn);
      const planHtmlQueued = renderPreviewHtml(sandbox.getDocument(), undefined, { emitPaths: true }).html;
      expect(planHtmlQueued).toContain('Build Queue (1)');
      expect(planHtmlQueued).toContain('Processing unit | ');
      expect(planHtmlQueued).not.toContain('No lines queued yet');
    } finally {
      sandbox.dispose();
    }
  });

  it('supports dynamic add, clear, destroy, valid checks, and catches infinite loops safely', async () => {
    const sandbox = new FactorioLuaSandbox();
    try {
      const doc = parseBlueprint(`
        <fui-frame name="win" direction="vertical">
          <fui-flow name="list" direction="vertical" />
          <fui-button name="add_btn">Add</fui-button>
          <fui-button name="clear_btn">Clear</fui-button>
        </fui-frame>
      `);
      const controller = `
        storage.n = 0
        script.on_event(defines.events.on_gui_click, function(e)
          if e.element.name == "add_btn" then
            storage.n = storage.n + 1
            refs.list.add{ type = "label", name = "row_" .. storage.n, caption = { "", "Row #", storage.n } }
          elseif e.element.name == "clear_btn" then
            local first = refs.list.row_1
            refs.list.clear()
            print("first valid after clear:", first and first.valid)
          end
        end)
      `;
      const loaded = await sandbox.load({
        controlLua: emitControlLua(doc),
        fnName: 'build',
        styles: doc.styles,
        controllerLua: controller,
      });
      expect(loaded.error).toBeNull();
      expect(loaded.ok).toBe(true);

      const html0 = renderPreviewHtml(sandbox.getDocument(), undefined, { emitPaths: true }).html;
      const addPath = /data-fui-path="([^"]+)" data-fui-name="add_btn"/.exec(html0)![1]!;
      const clearPath = /data-fui-path="([^"]+)" data-fui-name="clear_btn"/.exec(html0)![1]!;

      sandbox.dispatchEvent('on_gui_click', addPath);
      sandbox.dispatchEvent('on_gui_click', addPath);
      const htmlAdded = renderPreviewHtml(sandbox.getDocument()).html;
      expect(htmlAdded).toContain('Row #1');
      expect(htmlAdded).toContain('Row #2');

      const cleared = sandbox.dispatchEvent('on_gui_click', clearPath);
      expect(cleared.error).toBeNull();
      expect(cleared.ok).toBe(true);
      expect(renderPreviewHtml(sandbox.getDocument()).html).not.toContain('Row #1');
      expect(cleared.logs.some((l) => l.message.includes('first valid after clear:\tfalse'))).toBe(true);

      const loopRes = await sandbox.load({
        controlLua: emitControlLua(doc),
        fnName: 'build',
        styles: doc.styles,
        controllerLua: 'while true do end',
      });
      expect(loopRes.ok).toBe(false);
      expect(loopRes.error).toContain('instruction limit exceeded');
    } finally {
      sandbox.dispose();
    }
  });

  it('locks down Lua sandbox globals, blocks bytecode, and caps element count', async () => {
    const sandbox = new FactorioLuaSandbox();
    try {
      const doc = parseBlueprint('<fui-frame name="win" direction="vertical" />');
      const auditLua = `
        assert(debug == nil, "debug must be nil")
        assert(io == nil, "io must be nil")
        assert(dofile == nil, "dofile must be nil")
        assert(loadfile == nil, "loadfile must be nil")
        assert(os.execute == nil, "os.execute must be nil")
        assert(os.getenv == nil, "os.getenv must be nil")
        assert(package.loadlib == nil, "package.loadlib must be nil")
        assert(__fui_add == nil, "__fui_add must not leak to _G")
        assert(__fui_set == nil, "__fui_set must not leak to _G")
        assert(getmetatable(refs.win) == "LuaGuiElement", "metatable must be protected")
        assert(not pcall(require, "os"), "require('os') must fail")
        assert(not pcall(require, "io"), "require('io') must fail")
        assert(not pcall(require, "debug"), "require('debug') must fail")
        assert(not pcall(require, "package"), "require('package') must fail")
        local dumped = string.dump(function() return 1 end)
        local fn_bin, err_bin = load(dumped, "bin", "bt")
        assert(fn_bin == nil and err_bin ~= nil, "binary bytecode load must be rejected")
        print("sandbox-audit-passed")
      `;
      const res = await sandbox.load({
        controlLua: emitControlLua(doc),
        fnName: 'build',
        styles: doc.styles,
        controllerLua: auditLua,
      });
      expect(res.error).toBeNull();
      expect(res.ok).toBe(true);
      expect(res.logs.some((l) => l.message === 'sandbox-audit-passed')).toBe(true);

      const spamRes = await sandbox.load({
        controlLua: emitControlLua(doc),
        fnName: 'build',
        styles: doc.styles,
        controllerLua: 'for i = 1, 2500 do refs.win.add{ type = "label", caption = "x" } end',
      });
      expect(spamRes.ok).toBe(false);
      expect(spamRes.error).toContain('GUI element limit exceeded');
    } finally {
      sandbox.dispose();
    }
  });
});
