import { describe, expect, it } from 'vitest';
import {
  buildPickerRequestForCursor,
  inspectCursorContext,
  isHostToWorkbenchMessage,
  isWorkbenchToHostMessage,
} from '@factorio-menu-designer/editor-core';
import { COMPANION_SHELL_HTML } from './shell-html.js';
import { createMemoryVsCodeApi, createParentWindowHostApi, createVsCodeStorageAdapter } from './vscode-api.js';

const REQUIRED_WORKBENCH_IDS = [
  // PreviewWorkbenchController
  'right-preview',
  'right-lua',
  'preview-stage',
  'btn-preview-inspect',
  'btn-lua-live',
  'btn-scale',
  'diag-summary',
  'diag-list',
  'lua-fn-name',
  'lua-emit-switch',
  'lua-view-switch',
  'lua-diff-summary',
  'btn-copy-lua',
  'lua-output',
  'btn-lua-run',
  'btn-lua-stop',
  'lua-status',
  'lua-console-wrap',
  'btn-lua-console-toggle',
  'lua-console-chevron',
  'lua-console-badge',
  'btn-lua-console-expand',
  'btn-lua-clear-log',
  'lua-console',
  // PickerSuiteController
  'picker-doc-callout',
  'picker-doc-title',
  'picker-doc-sub',
  'picker-doc-body',
  'btn-picker-doc-ref',
  'link-picker-doc-ext',
  'style-menu-popover',
  'btn-style-menu-preview',
  'btn-style-menu-expand',
  'style-menu-search',
  'style-menu-count',
  'style-menu-pager',
  'style-menu-prev',
  'style-menu-page',
  'style-menu-next',
  'style-menu-list',
  'style-menu-rail',
  'sprite-menu-popover',
  'btn-sprite-menu-expand',
  'sprite-menu-search',
  'sprite-in-file-bar',
  'sprite-in-file-list',
  'sprite-menu-tabs-bar',
  'sprite-menu-tabs',
  'sprite-tab-more-wrap',
  'btn-sprite-tab-more',
  'sprite-tab-more-menu',
  'sprite-menu-subtabs',
  'sprite-menu-count',
  'sprite-menu-pager',
  'sprite-menu-prev',
  'sprite-menu-page',
  'sprite-menu-next',
  'sprite-menu-body',
  'sprite-menu-footer',
  'font-menu-popover',
  'font-menu-search',
  'font-menu-list',
  'color-menu-popover',
  'color-palette-grid',
  'color-custom-input',
  'color-custom-rgb',
  'btn-color-apply',
  // CatalogBrowserController
  'icon-search',
  'icon-cat',
  'icon-count',
  'icon-pager',
  'icon-prev',
  'icon-page',
  'icon-next',
  'icon-grid',
  'style-selection-bar',
  'style-selection-label',
  'btn-style-tab-doc',
  'btn-style-match',
  'style-search',
  'style-type',
  'style-count',
  'style-pager',
  'style-prev',
  'style-page',
  'style-next',
  'style-list',
  // DocsModalController
  'docs-modal',
  'docs-ext-link',
  'btn-docs-close',
  'docs-search',
  'docs-nav-list',
  'docs-topic-title',
  'docs-topic-sub',
  'docs-topic-summary',
  'docs-topic-fields',
  'docs-topic-example',
  'docs-topic-related',
  // Companion Webview controls
  'companion-doc-label',
  'wv-kit-loaded-group',
  'btn-wv-kit-menu',
  'companion-kit-loaded-label',
  'wv-kit-dropdown',
  'btn-wv-kit-menu-select',
  'btn-wv-kit-menu-extract',
  'wv-kit-setup-group',
  'companion-kit-status',
  'btn-wv-select-kit',
  'btn-wv-extract-kit',
  'btn-wv-docs',
  'btn-wv-open-test-lua',
  'btn-wv-diff-editor',
  'btn-wv-write-mod',
  'lua-gen-group',
  'lua-gen-sep',
  'right-icons',
  'right-styles',
  'picker-tab-header',
  'picker-snippet-before',
  'picker-snippet-before-line',
  'picker-snippet-before-code',
  'picker-snippet-active',
  'picker-snippet-line',
  'picker-snippet-code',
  'picker-snippet-after',
  'picker-snippet-after-line',
  'picker-snippet-after-code',
  'btn-picker-tab-close',
  'picker-backdrop',
  'toast',
];

describe('VS Code Companion Webview shell and storage adapter', () => {
  it('stores workbench preferences inside vscode getState/setState without erasing sibling state', () => {
    const api = createMemoryVsCodeApi();
    api.setState({ externalFlag: 42 });
    const adapter = createVsCodeStorageAdapter(api);

    expect(adapter.getItem('fui:starred-styles:v1')).toBeNull();
    adapter.setItem('fui:starred-styles:v1', '["confirm_button"]');
    expect(adapter.getItem('fui:starred-styles:v1')).toBe('["confirm_button"]');
    expect((api.getState() as Record<string, unknown>).externalFlag).toBe(42);

    adapter.removeItem('fui:starred-styles:v1');
    expect(adapter.getItem('fui:starred-styles:v1')).toBeNull();
  });

  it('provides unique IDs for every workbench-ui controller element and required data attributes', () => {
    const foundIds: string[] = [];
    for (const match of COMPANION_SHELL_HTML.matchAll(/\bid="([^"]+)"/g)) {
      foundIds.push(match[1]!);
    }

    const counts = new Map<string, number>();
    for (const id of foundIds) counts.set(id, (counts.get(id) ?? 0) + 1);
    const duplicates = [...counts.entries()].filter(([, n]) => n > 1).map(([id]) => id);
    expect(duplicates).toEqual([]);

    const idSet = new Set(foundIds);
    const missing = REQUIRED_WORKBENCH_IDS.filter((req) => !idSet.has(req));
    expect(missing).toEqual([]);

    expect(COMPANION_SHELL_HTML).toContain('data-right-tab="preview"');
    expect(COMPANION_SHELL_HTML).toContain('data-right-tab="control"');
    expect(COMPANION_SHELL_HTML).toContain('data-right-tab="data"');
    expect(COMPANION_SHELL_HTML).toContain('data-lua-emit="vanilla"');
    expect(COMPANION_SHELL_HTML).toContain('data-lua-emit="flib"');
    expect(COMPANION_SHELL_HTML).toContain('data-lua-view="code"');
    expect(COMPANION_SHELL_HTML).toContain('data-lua-view="diff"');
  });

  it('forwards messages to parent window postMessage with explicit origin fallback', () => {
    const sent: Array<{ message: unknown; origin: string }> = [];
    const api = createParentWindowHostApi(
      {
        postMessage(message, targetOrigin) {
          sent.push({ message, origin: targetOrigin });
        },
      },
      'http://localhost:5757',
    );
    api.postMessage({ type: 'workbench/ready' });
    expect(sent).toEqual([{ message: { type: 'workbench/ready' }, origin: 'http://localhost:5757' }]);

    const opaqueApi = createParentWindowHostApi(
      {
        postMessage(message, targetOrigin) {
          sent.push({ message, origin: targetOrigin });
        },
      },
      'null',
    );
    opaqueApi.postMessage({ type: 'picker/closed' });
    expect(sent[1]).toEqual({ message: { type: 'picker/closed' }, origin: '*' });
  });

  it('resolves cursor picker requests and new embed protocol messages', () => {
    const src = `return {\n  type = "sprite-button",\n  style = "slot_button",\n  sprite = "item/iron-plate",\n}\n`;
    const offset = src.indexOf('slot_button');
    const inspected = inspectCursorContext(src, offset, 'lua');

    const styleReq = buildPickerRequestForCursor(inspected, ['item/iron-plate'], 'style');
    expect(styleReq?.mode).toBe('style');

    const spriteReq = buildPickerRequestForCursor(inspected, ['item/iron-plate'], 'sprite');
    expect(spriteReq?.mode).toBe('sprite');

    const fontReq = buildPickerRequestForCursor(inspected, [], 'font');
    expect(fontReq).toBeNull();

    expect(isHostToWorkbenchMessage({ type: 'picker/openAtCursor', preferred: 'style' })).toBe(true);
    expect(
      isWorkbenchToHostMessage({
        type: 'lua/requestWriteToMod',
        kind: 'control',
        code: 'return {}',
        fnName: 'build',
        emitFormat: 'vanilla',
      }),
    ).toBe(true);
    expect(isWorkbenchToHostMessage({ type: 'doc/diagnostics', diagnostics: [] })).toBe(true);
  });
});
