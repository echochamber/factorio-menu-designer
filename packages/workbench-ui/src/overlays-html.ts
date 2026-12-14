// Shared picker popovers, Factorio doc callout, quick-reference modal, and toast DOM fragment used by Browser and VS Code hosts.

export const SHARED_OVERLAYS_HTML = `
<div id="picker-doc-callout" class="picker-doc-callout" hidden>
  <div class="cm-doc-tip">
    <div class="cm-doc-tip-head">
      <strong id="picker-doc-title"></strong>
      <span id="picker-doc-sub" class="cm-doc-tip-sub"></span>
    </div>
    <p id="picker-doc-body" class="cm-doc-tip-body"></p>
    <div class="cm-doc-tip-foot">
      <button id="btn-picker-doc-ref" type="button" class="cm-doc-link">Quick reference</button>
      <a id="link-picker-doc-ext" class="cm-doc-link" href="https://lua-api.factorio.com/latest/" target="_blank" rel="noopener noreferrer">Factorio Docs ↗</a>
    </div>
  </div>
</div>

<div id="style-menu-popover" class="style-popover" hidden>
  <div class="style-popover-head">
    <span class="picker-badge picker-badge-style">
      <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <path d="M8 1.5a6.5 6.5 0 1 0 0 13c1.1 0 1.8-.65 1.8-1.5 0-.42-.16-.77-.42-1.05-.24-.27-.38-.58-.38-.95 0-.83.67-1.5 1.5-1.5h1.5A2.5 2.5 0 0 0 14.5 7C14.5 3.96 11.59 1.5 8 1.5zm-3.25 7a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm1.5-3a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm3.5 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm1.75 2.75a1 1 0 1 1 0-2 1 1 0 0 1 0 2z" />
      </svg>
      <span>Style Selector</span>
    </span>
    <div class="style-popover-head-actions">
      <button id="btn-style-menu-preview" type="button" class="btn btn-xs">Hide preview</button>
      <button id="btn-style-menu-expand" type="button" class="btn btn-xs btn-icon" title="Expand" aria-label="Expand"></button>
    </div>
  </div>
  <div class="style-popover-search">
    <div class="search-field">
      <input id="style-menu-search" class="input" type="search" autocomplete="off" placeholder="Search styles..." />
      <kbd class="search-kbd" aria-hidden="true">/</kbd>
    </div>
  </div>
  <div class="meta-bar meta-bar-pager">
    <span id="style-menu-count">0 styles</span>
    <div id="style-menu-pager" class="pager" hidden>
      <button id="style-menu-prev" type="button" class="btn btn-xs">Prev</button>
      <span id="style-menu-page" class="pager-label">1 / 1</span>
      <button id="style-menu-next" type="button" class="btn btn-xs">Next</button>
    </div>
  </div>
  <div class="style-popover-body">
    <div id="style-menu-list" class="style-popover-list" role="listbox"></div>
    <div id="style-menu-rail" class="style-jump-rail" hidden aria-label="Jump to letter"></div>
  </div>
</div>

<div id="sprite-menu-popover" class="style-popover sprite-popover" hidden>
  <div class="style-popover-head">
    <span class="picker-badge picker-badge-sprite">
      <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <rect x="2" y="2" width="5" height="5" rx="1" />
        <rect x="9" y="2" width="5" height="5" rx="1" />
        <rect x="2" y="9" width="5" height="5" rx="1" />
        <rect x="9" y="9" width="5" height="5" rx="1" />
      </svg>
      <span>Sprite Selector</span>
    </span>
    <div class="style-popover-head-actions">
      <button id="btn-sprite-menu-expand" type="button" class="btn btn-xs btn-icon" title="Expand" aria-label="Expand"></button>
    </div>
  </div>
  <div class="style-popover-search">
    <div class="search-field">
      <input id="sprite-menu-search" class="input" type="search" autocomplete="off" placeholder="Search sprites..." />
      <kbd class="search-kbd" aria-hidden="true">/</kbd>
    </div>
  </div>
  <div id="sprite-in-file-bar" class="sprite-in-file-bar" hidden>
    <span class="sprite-in-file-label">In file</span>
    <div id="sprite-in-file-list" class="sprite-in-file-list"></div>
  </div>
  <div id="sprite-menu-tabs-bar" class="sprite-tabs-bar">
    <div id="sprite-menu-tabs" class="sprite-tabs" role="tablist"></div>
    <div id="sprite-tab-more-wrap" class="sprite-tab-more-wrap" hidden>
      <button id="btn-sprite-tab-more" type="button" class="sprite-tab-btn sprite-tab-more-btn" aria-haspopup="menu" aria-expanded="false">▾</button>
      <div id="sprite-tab-more-menu" class="sprite-tab-more-menu" role="menu" hidden></div>
    </div>
  </div>
  <div id="sprite-menu-subtabs" class="sprite-subtabs" role="tablist" hidden></div>
  <div class="meta-bar meta-bar-pager">
    <span id="sprite-menu-count">0 sprites</span>
    <div id="sprite-menu-pager" class="pager" hidden>
      <button id="sprite-menu-prev" type="button" class="btn btn-xs">Prev</button>
      <span id="sprite-menu-page" class="pager-label">1 / 1</span>
      <button id="sprite-menu-next" type="button" class="btn btn-xs">Next</button>
    </div>
  </div>
  <div id="sprite-menu-body" class="sprite-popover-body" role="listbox"></div>
  <div id="sprite-menu-footer" class="sprite-popover-footer">&nbsp;</div>
</div>

<div id="font-menu-popover" class="style-popover font-picker-popover" hidden>
  <div class="style-popover-head">
    <span class="picker-badge picker-badge-style"><span>Font Selector</span></span>
  </div>
  <div class="style-popover-search">
    <input id="font-menu-search" class="input" type="search" autocomplete="off" placeholder="Search fonts..." />
  </div>
  <div id="font-menu-list" class="font-picker-list" role="listbox"></div>
</div>

<div id="color-menu-popover" class="style-popover color-picker-popover" hidden>
  <div class="style-popover-head">
    <span class="picker-badge picker-badge-style"><span>Factorio RGB Color</span></span>
  </div>
  <div id="color-palette-grid" class="color-palette-grid"></div>
  <div class="color-custom-row">
    <input id="color-custom-input" type="color" value="#ffe6c0" aria-label="Custom color" />
    <code id="color-custom-rgb" class="status-text">255, 230, 192</code>
    <button id="btn-color-apply" type="button" class="btn btn-xs btn-primary">Apply</button>
  </div>
</div>

<div id="docs-modal" class="docs-backdrop" hidden role="dialog" aria-modal="true" aria-labelledby="docs-topic-title">
  <div class="docs-dialog">
    <div class="docs-dialog-head">
      <div class="docs-dialog-title-group">
        <span class="docs-dialog-title">Factorio 2.0 Reference</span>
        <a id="docs-ext-link" class="link-subtle" href="https://lua-api.factorio.com/latest/classes/LuaGuiElement.html" target="_blank" rel="noopener noreferrer">lua-api.factorio.com ↗</a>
      </div>
      <button id="btn-docs-close" type="button" class="btn btn-xs">Close</button>
    </div>
    <div class="docs-dialog-body">
      <aside class="docs-nav">
        <div class="search-field">
          <input id="docs-search" class="input" type="search" placeholder="Search docs..." />
          <kbd class="search-kbd" aria-hidden="true">/</kbd>
        </div>
        <div id="docs-nav-list" class="docs-nav-list"></div>
      </aside>
      <article id="docs-detail" class="docs-detail">
        <h2 id="docs-topic-title" class="docs-topic-title"></h2>
        <div id="docs-topic-sub" class="docs-topic-sub"></div>
        <p id="docs-topic-summary" class="docs-topic-summary"></p>
        <div id="docs-topic-fields" class="docs-topic-fields"></div>
        <pre id="docs-topic-example" class="docs-topic-example" hidden></pre>
        <div id="docs-topic-related" class="docs-topic-related" hidden></div>
      </article>
    </div>
  </div>
</div>

<div id="toast" class="toast" hidden></div>
`;

export function mountSharedOverlays(container: HTMLElement = document.body): void {
  if (document.getElementById('style-menu-popover')) return;
  container.insertAdjacentHTML('beforeend', SHARED_OVERLAYS_HTML);
}
