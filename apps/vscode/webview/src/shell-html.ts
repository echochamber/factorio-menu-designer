// Shared Companion Webview DOM shell preserving every element ID expected by @factorio-menu-designer/workbench-ui.
import { SHARED_OVERLAYS_HTML } from '@factorio-menu-designer/workbench-ui';

export const COMPANION_SHELL_HTML = `
<header class="topbar companion-topbar">
  <div class="brand">
    <span id="companion-doc-label" class="brand-title">Factorio Live Preview</span>
  </div>
  <div class="toolbar-group companion-toolbar">
    <div id="wv-kit-loaded-group" class="kit-menu-wrap" hidden>
      <button id="btn-wv-kit-menu" type="button" class="btn btn-xs btn-kit-pill" aria-haspopup="menu" aria-expanded="false" title="Switch or re-extract Factorio UI kit">
        <span class="kit-dot" aria-hidden="true"></span>
        <span id="companion-kit-loaded-label">Factorio</span>
        <span class="kit-caret" aria-hidden="true">▾</span>
      </button>
      <div id="wv-kit-dropdown" class="kit-dropdown-menu" role="menu" hidden>
        <button id="btn-wv-kit-menu-select" type="button" class="kit-dropdown-item" role="menuitem">Switch Kit Folder...</button>
        <button id="btn-wv-kit-menu-extract" type="button" class="kit-dropdown-item" role="menuitem">Re-extract from Factorio</button>
      </div>
    </div>
    <div id="wv-kit-setup-group" class="ctrl-group">
      <span id="companion-kit-status" class="status-text" title="Using built-in wireframe styles">Wireframe</span>
      <button id="btn-wv-select-kit" type="button" class="btn btn-xs" title="Select an extracted Factorio kit folder">Select Kit</button>
      <button id="btn-wv-extract-kit" type="button" class="btn btn-xs btn-primary" title="Extract Factorio sprites & styles locally">Extract Kit</button>
    </div>
    <span class="ctrl-sep" aria-hidden="true"></span>
    <div class="ctrl-group" role="group" aria-label="Checkpoints">
      <button id="btn-wv-checkpoint" type="button" class="btn btn-xs btn-with-icon" title="Save checkpoint for diffing or restoring">
        <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <path d="M4 2.5h8a1 1 0 0 1 1 1V14l-5-3-5 3V3.5a1 1 0 0 1 1-1z" />
        </svg>
        <span>Checkpoint</span>
      </button>
      <button id="btn-wv-restore" type="button" class="btn btn-xs" hidden title="Restore last saved checkpoint">Restore</button>
    </div>
    <span class="ctrl-sep" aria-hidden="true"></span>
    <button id="btn-wv-docs" type="button" class="btn btn-xs btn-ghost btn-with-icon" title="Open Factorio 2.0 Quick Reference">
      <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M3 2.5h8.5a1.5 1.5 0 0 1 1.5 1.5v9.5H4.5A1.5 1.5 0 0 0 3 15V2.5z" />
        <path d="M3 13.5h10" />
      </svg>
      <span>Docs</span>
    </button>
  </div>
</header>

<main class="companion-main">
  <div class="tabs right-tabs companion-tabs" role="tablist">
    <button type="button" class="tab-btn active" data-right-tab="preview">Live Preview</button>
    <button type="button" class="tab-btn" data-right-tab="control">control.lua</button>
    <button type="button" class="tab-btn" data-right-tab="data">data.lua</button>
    <button type="button" class="tab-btn" data-companion-tab="icons">Icons</button>
    <button type="button" class="tab-btn" data-companion-tab="styles">Styles</button>
  </div>

  <div id="right-preview" class="tab-panel">
    <div class="subbar preview-bar">
      <span id="diag-summary" class="status-text" hidden></span>
      <div class="preview-bar-right ctrl-group">
        <button id="btn-preview-inspect" type="button" class="btn btn-xs btn-with-icon" title="Click any widget to reveal its line in the active editor (or Alt+Click)">
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5L14 14" />
          </svg>
          <span>Inspect</span>
        </button>
        <button id="btn-lua-live" type="button" class="btn btn-xs" hidden title="Run Test Lua handlers against the live preview">Lua: Off</button>
        <button id="btn-scale" type="button" class="btn btn-xs btn-scale" title="Cycle preview zoom (1x, 1.5x, 2x)">1x</button>
      </div>
    </div>
    <div class="preview-canvas">
      <div id="preview-stage" class="preview-stage"></div>
    </div>
    <div id="diag-list" class="diag-list" hidden></div>
    <div id="lua-console-wrap" class="lua-console-wrap companion-console-wrap">
      <div class="lua-console-bar">
        <button id="btn-lua-console-toggle" type="button" class="console-toggle" aria-expanded="false" title="Collapse or expand Test Lua console">
          <span id="lua-console-chevron" aria-hidden="true">▸</span>
          <span class="pane-title">Test Lua</span>
          <span id="lua-console-badge" class="status-text" hidden></span>
          <span id="lua-status" class="status-text lua-status-right">Off</span>
        </button>
        <div class="console-actions">
          <div class="ctrl-group" role="group" aria-label="Lua runtime">
            <button id="btn-lua-run" type="button" class="btn btn-xs">Run</button>
            <button id="btn-lua-stop" type="button" class="btn btn-xs" disabled>Stop</button>
          </div>
          <span class="ctrl-sep" aria-hidden="true"></span>
          <button id="btn-wv-open-test-lua" type="button" class="btn btn-xs btn-ghost" title="Open or create sibling *.preview.lua in VS Code">Edit .preview.lua</button>
          <button id="btn-lua-console-expand" type="button" class="btn btn-xs btn-ghost" hidden title="Toggle taller console view">Expand</button>
          <button id="btn-lua-clear-log" type="button" class="btn btn-xs btn-ghost" hidden>Clear</button>
        </div>
      </div>
      <div id="lua-console" class="lua-console" hidden></div>
    </div>
  </div>

  <div id="right-lua" class="tab-panel" hidden>
    <div class="subbar lua-subbar">
      <div id="lua-gen-group" class="ctrl-group">
        <label class="fn-label">
          <span class="ctrl-micro-label">Fn</span>
          <input id="lua-fn-name" class="input input-sm" type="text" value="build" />
        </label>
        <span class="ctrl-micro-label">Format</span>
        <div id="lua-emit-switch" class="fmt-switch fmt-switch-emit" role="group" aria-label="control.lua format">
          <button type="button" class="fmt-btn active" data-lua-emit="vanilla">Vanilla</button>
          <button type="button" class="fmt-btn" data-lua-emit="flib">flib_gui</button>
        </div>
      </div>
      <span id="lua-gen-sep" class="ctrl-sep" aria-hidden="true"></span>
      <div class="ctrl-group">
        <span class="ctrl-micro-label">View</span>
        <div id="lua-view-switch" class="fmt-switch" role="group" aria-label="Lua view mode">
          <button type="button" class="fmt-btn active" data-lua-view="code">Code</button>
          <button type="button" class="fmt-btn" data-lua-view="diff">Diff</button>
        </div>
        <span id="lua-diff-summary" class="diff-stat-pill" hidden></span>
        <button id="btn-wv-diff-editor" type="button" class="btn btn-xs btn-ghost btn-with-icon" title="Open side-by-side diff in VS Code editor">
          <span>VS Code Diff ↗</span>
        </button>
      </div>
      <span class="ctrl-spacer"></span>
      <div class="ctrl-group">
        <button id="btn-copy-lua" type="button" class="btn btn-xs btn-with-icon">
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
            <rect x="5" y="5" width="8" height="9" rx="1.5" />
            <path d="M3 11V3.5A1.5 1.5 0 0 1 4.5 2H11" />
          </svg>
          <span>Copy Lua</span>
        </button>
      </div>
    </div>
    <pre id="lua-output" class="code-output"></pre>
  </div>

  <div id="right-icons" class="tab-panel" hidden>
    <div class="subbar">
      <div class="search-field">
        <input id="icon-search" class="input" type="search" placeholder="Search icons..." />
        <kbd class="search-kbd" aria-hidden="true">/</kbd>
      </div>
      <select id="icon-cat" class="select" aria-label="Icon category">
        <option value="">All</option>
      </select>
    </div>
    <div class="meta-bar meta-bar-pager">
      <span id="icon-count"></span>
      <div id="icon-pager" class="pager" hidden>
        <button id="icon-prev" type="button" class="btn btn-xs">Prev</button>
        <span id="icon-page" class="pager-label">1 / 1</span>
        <button id="icon-next" type="button" class="btn btn-xs">Next</button>
      </div>
    </div>
    <div id="icon-grid" class="icon-grid"></div>
  </div>

  <div id="right-styles" class="tab-panel" hidden>
    <div id="style-selection-bar" class="selection-bar" hidden>
      <span id="style-selection-label" class="selection-label"></span>
      <div class="selection-actions">
        <button id="btn-style-tab-doc" type="button" class="link-subtle" hidden>Docs</button>
        <button id="btn-style-match" type="button" class="btn btn-xs" hidden>Compatible</button>
      </div>
    </div>
    <div class="subbar">
      <div class="search-field">
        <input id="style-search" class="input" type="search" placeholder="Search styles..." />
        <kbd class="search-kbd" aria-hidden="true">/</kbd>
      </div>
      <select id="style-type" class="select" aria-label="Style type">
        <option value="">All types</option>
      </select>
    </div>
    <div class="meta-bar meta-bar-pager">
      <span id="style-count"></span>
      <div id="style-pager" class="pager" hidden>
        <button id="style-prev" type="button" class="btn btn-xs">Prev</button>
        <span id="style-page" class="pager-label">1 / 1</span>
        <button id="style-next" type="button" class="btn btn-xs">Next</button>
      </div>
    </div>
    <div id="style-list" class="style-list"></div>
  </div>
</main>

<div id="picker-backdrop" class="picker-backdrop" hidden></div>

<div id="picker-tab-header" class="picker-tab-header" hidden>
  <div class="picker-snippet-stack">
    <div id="picker-snippet-before" class="picker-snippet-row is-context" hidden>
      <span id="picker-snippet-before-line" class="picker-snippet-line"></span>
      <code id="picker-snippet-before-code" class="picker-snippet-code"></code>
    </div>
    <div id="picker-snippet-active" class="picker-snippet-row is-active">
      <span id="picker-snippet-line" class="picker-snippet-line"></span>
      <code id="picker-snippet-code" class="picker-snippet-code"></code>
    </div>
    <div id="picker-snippet-after" class="picker-snippet-row is-context" hidden>
      <span id="picker-snippet-after-line" class="picker-snippet-line"></span>
      <code id="picker-snippet-after-code" class="picker-snippet-code"></code>
    </div>
  </div>
  <button id="btn-picker-tab-close" type="button" class="btn btn-xs picker-tab-close" title="Close picker (Esc)">Close (Esc)</button>
</div>

${SHARED_OVERLAYS_HTML}
`;

export function ensureStyleTags(): void {
  const head = document.head ?? document.body;
  for (const id of ['kit-css', 'custom-css', 'preview-icon-css']) {
    if (document.getElementById(id)) continue;
    const styleEl = document.createElement('style');
    styleEl.id = id;
    head.appendChild(styleEl);
  }
}

export function mountCompanionShell(root?: HTMLElement | null): HTMLElement {
  ensureStyleTags();
  const host = root ?? document.getElementById('app') ?? document.body;
  host.innerHTML = COMPANION_SHELL_HTML;
  return host;
}
