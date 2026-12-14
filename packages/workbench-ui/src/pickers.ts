// Portable Style, Sprite, Font, and Color picker suite shared by Browser CodeMirror and VS Code Companion Webview hosts.
import type { BlueprintDocument } from '@echochamber/factorio-menu-designer';
import {
  FACTORIO_FONTS,
  FACTORIO_UI_COLORS,
  PAGE_SIZE,
  applySpriteToElement,
  applyStyleDefProp,
  applyStyleToElement,
  availableSpriteTabs,
  buildSpriteCatalog,
  collectSpritesInDoc,
  groupSpritesForTab,
  isStyleCompatibleWithSelection,
  isStylePreviewMeaningful,
  lookupFactorioDoc,
  paginate,
  searchSpriteCatalog,
  subgroupIdForSprite,
  tabIdForSprite,
  type AnchorRectLike,
  type ExtraSpriteAttrAtCursor,
  type FactorioDocEntry,
  type PickerOpenRequest,
  type RichTextCursorContext,
  type SelectedElement,
  type SpriteCatalogItem,
  type StyleDefAtCursor,
  type WorkbenchHostBridge,
  type WorkbenchStorageAdapter,
  MemoryStorageAdapter,
} from '@factorio-menu-designer/editor-core';
import type { AssetProvider, PackManifestLite } from './assets.js';
import {
  type StyleEntry,
  activeStyleTypeForSelection,
  appendSpriteThumbNode,
  buildCurrentStyleHtml,
  byId,
  createStyleRow,
  filterAndRankStyles,
  fitSwatchSlots,
  getAllStyles,
  makeStyleSwatchObserver,
  renderPager,
} from './shared-ui.js';

const STARRED_STYLES_KEY = 'fui:starred-styles:v1';

const EXPAND_ICON_SVG =
  '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<polyline points="10 2 14 2 14 6"/><line x1="14" y1="2" x2="9.5" y2="6.5"/>' +
  '<polyline points="6 14 2 14 2 10"/><line x1="2" y1="14" x2="6.5" y2="9.5"/>' +
  '</svg>';

const COLLAPSE_ICON_SVG =
  '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<polyline points="9.5 6.5 9.5 2.5 13.5 6.5"/><line x1="14" y1="2" x2="9.5" y2="6.5"/>' +
  '<polyline points="6.5 9.5 6.5 13.5 2.5 9.5"/><line x1="2" y1="14" x2="6.5" y2="9.5"/>' +
  '</svg>';

export interface PickerDocumentState {
  source: string;
  doc: BlueprintDocument;
  manifest: PackManifestLite;
  provider: AssetProvider;
  selectedElement: SelectedElement | null;
  selectedStyleDef: StyleDefAtCursor | null;
  extraSpriteAttr: ExtraSpriteAttrAtCursor | null;
  richTextCtx: RichTextCursorContext | null;
}

export interface PickerSuiteOptions {
  bridge: WorkbenchHostBridge;
  storage?: WorkbenchStorageAdapter;
  getState: () => PickerDocumentState;
  getExpandedContainerRect?: () => AnchorRectLike;
  getScrollerRect?: () => AnchorRectLike | null;
  getVerticalLift?: () => number;
  setVerticalLift?: (offsetPx: number) => void;
  resolveAnchorRect?: () => AnchorRectLike | null;
  isOutsideClickIgnored?: (target: HTMLElement) => boolean;
  onTransientPreview?: (sel: SelectedElement | null, patch: { style?: string; sprite?: string }) => void;
  onClearTransientPreview?: (commitPending?: boolean) => void;
  onOpenDocs?: (entry: FactorioDocEntry) => void;
  onVisibilityChange?: () => void;
  onRequestEditorFocus?: () => void;
}

function hexToFactorioRgb(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return `${r}, ${g}, ${b}`;
}

export class PickerSuiteController {
  private readonly bridge: WorkbenchHostBridge;
  private readonly storage: WorkbenchStorageAdapter;
  private readonly opts: PickerSuiteOptions;

  private readonly pickerDocCallout = byId<HTMLDivElement>('picker-doc-callout');
  private readonly pickerDocTitle = byId<HTMLElement>('picker-doc-title');
  private readonly pickerDocSub = byId<HTMLSpanElement>('picker-doc-sub');
  private readonly pickerDocBody = byId<HTMLParagraphElement>('picker-doc-body');
  private readonly btnPickerDocRef = byId<HTMLButtonElement>('btn-picker-doc-ref');
  private readonly linkPickerDocExt = byId<HTMLAnchorElement>('link-picker-doc-ext');

  private readonly styleMenuPopover = byId<HTMLDivElement>('style-menu-popover');
  private readonly btnStyleMenuPreview = byId<HTMLButtonElement>('btn-style-menu-preview');
  private readonly btnStyleMenuExpand = byId<HTMLButtonElement>('btn-style-menu-expand');
  private readonly styleMenuSearch = byId<HTMLInputElement>('style-menu-search');
  private readonly styleMenuCount = byId<HTMLSpanElement>('style-menu-count');
  private readonly styleMenuPager = byId<HTMLDivElement>('style-menu-pager');
  private readonly styleMenuPrev = byId<HTMLButtonElement>('style-menu-prev');
  private readonly styleMenuPageLabel = byId<HTMLSpanElement>('style-menu-page');
  private readonly styleMenuNext = byId<HTMLButtonElement>('style-menu-next');
  private readonly styleMenuList = byId<HTMLDivElement>('style-menu-list');
  private readonly styleMenuRail = byId<HTMLDivElement>('style-menu-rail');

  private readonly spriteMenuPopover = byId<HTMLDivElement>('sprite-menu-popover');
  private readonly btnSpriteMenuExpand = byId<HTMLButtonElement>('btn-sprite-menu-expand');
  private readonly spriteMenuSearch = byId<HTMLInputElement>('sprite-menu-search');
  private readonly spriteInFileBar = byId<HTMLDivElement>('sprite-in-file-bar');
  private readonly spriteInFileList = byId<HTMLDivElement>('sprite-in-file-list');
  private readonly spriteMenuTabsBar = byId<HTMLDivElement>('sprite-menu-tabs-bar');
  private readonly spriteMenuTabs = byId<HTMLDivElement>('sprite-menu-tabs');
  private readonly spriteTabMoreWrap = byId<HTMLDivElement>('sprite-tab-more-wrap');
  private readonly btnSpriteTabMore = byId<HTMLButtonElement>('btn-sprite-tab-more');
  private readonly spriteTabMoreMenu = byId<HTMLDivElement>('sprite-tab-more-menu');
  private readonly spriteMenuSubtabs = byId<HTMLDivElement>('sprite-menu-subtabs');
  private readonly spriteMenuCount = byId<HTMLSpanElement>('sprite-menu-count');
  private readonly spriteMenuPager = byId<HTMLDivElement>('sprite-menu-pager');
  private readonly spriteMenuPrev = byId<HTMLButtonElement>('sprite-menu-prev');
  private readonly spriteMenuPageLabel = byId<HTMLSpanElement>('sprite-menu-page');
  private readonly spriteMenuNext = byId<HTMLButtonElement>('sprite-menu-next');
  private readonly spriteMenuBody = byId<HTMLDivElement>('sprite-menu-body');
  private readonly spriteMenuFooter = byId<HTMLDivElement>('sprite-menu-footer');

  private readonly fontMenuPopover = byId<HTMLDivElement>('font-menu-popover');
  private readonly fontMenuSearch = byId<HTMLInputElement>('font-menu-search');
  private readonly fontMenuList = byId<HTMLDivElement>('font-menu-list');

  private readonly colorMenuPopover = byId<HTMLDivElement>('color-menu-popover');
  private readonly colorPaletteGrid = byId<HTMLDivElement>('color-palette-grid');
  private readonly colorCustomInput = byId<HTMLInputElement>('color-custom-input');
  private readonly colorCustomRgb = byId<HTMLElement>('color-custom-rgb');
  private readonly btnColorApply = byId<HTMLButtonElement>('btn-color-apply');

  private styleMenuOpen = false;
  private styleMenuExpanded = false;
  private styleMenuAnchorRect: AnchorRectLike | null = null;
  private styleMenuShowPreviews = true;
  private styleMenuPage = 1;
  private styleMenuHighlight = 0;
  private styleMenuVisibleItems: StyleEntry[] = [];
  private styleMenuObserver: IntersectionObserver | null = null;
  private stylePickerMode: 'element' | 'style-parent' = 'element';

  private spriteCatalogCache: SpriteCatalogItem[] = [];
  private spriteTabsCache: ReturnType<typeof availableSpriteTabs> | null = null;
  private spriteSubgroupsCache = new Map<string, ReturnType<typeof groupSpritesForTab>>();
  private spriteMenuOpen = false;
  private spriteMenuExpanded = false;
  private spriteMenuAnchorRect: AnchorRectLike | null = null;
  private spriteMenuTab = 'items';
  private spriteMenuSubgroup = '';
  private spriteMenuPage = 1;
  private spriteMenuVisibleItems: SpriteCatalogItem[] = [];
  private spriteMenuObserver: IntersectionObserver | null = null;
  private spritePickerMode: 'sprite' | 'extra-attr' | 'rich-text' = 'sprite';
  private explicitInFileSprites: string[] | null = null;

  private fontMenuOpen = false;
  private colorMenuOpen = false;

  private activePickerDocEntry: FactorioDocEntry | null = null;
  private activePickerLiftPx = 0;
  private readonly starredStyles = new Set<string>();
  private styleCloseTimer: ReturnType<typeof setTimeout> | undefined;
  private spriteCloseTimer: ReturnType<typeof setTimeout> | undefined;
  private calloutCloseTimer: ReturnType<typeof setTimeout> | undefined;
  private jumpRailRafId = 0;
  private readonly listenerAbort = new AbortController();

  constructor(opts: PickerSuiteOptions) {
    this.bridge = opts.bridge;
    this.storage = opts.storage ?? new MemoryStorageAdapter();
    this.opts = opts;
    this.loadStarredStyles();
    this.wireEvents();
  }

  private loadStarredStyles(): void {
    const raw = this.storage.getItem(STARRED_STYLES_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const s of parsed) {
          if (typeof s === 'string' && s) this.starredStyles.add(s);
        }
      }
    } catch {
      // Ignore malformed shortlist entries.
    }
  }

  private saveStarredStyles(): void {
    this.storage.setItem(STARRED_STYLES_KEY, JSON.stringify([...this.starredStyles]));
  }

  isStyleOpen(): boolean {
    return this.styleMenuOpen;
  }

  isSpriteOpen(): boolean {
    return this.spriteMenuOpen;
  }

  isFontOpen(): boolean {
    return this.fontMenuOpen;
  }

  isColorOpen(): boolean {
    return this.colorMenuOpen;
  }

  isAnyOpen(): boolean {
    return this.styleMenuOpen || this.spriteMenuOpen || this.fontMenuOpen || this.colorMenuOpen;
  }

  getActivePickerKind(): 'style' | 'sprite' | 'font' | 'color' | null {
    if (this.styleMenuOpen) return 'style';
    if (this.spriteMenuOpen) return 'sprite';
    if (this.fontMenuOpen) return 'font';
    if (this.colorMenuOpen) return 'color';
    return null;
  }

  getActiveSearchInput(): HTMLInputElement | null {
    if (this.styleMenuOpen) return this.styleMenuSearch;
    if (this.spriteMenuOpen) return this.spriteMenuSearch;
    return null;
  }

  refreshSpriteCatalog(): void {
    const { manifest } = this.opts.getState();
    this.spriteCatalogCache = buildSpriteCatalog(manifest.icons);
    this.spriteTabsCache = null;
    this.spriteSubgroupsCache.clear();
    this.styleMenuPage = 1;
    this.spriteMenuPage = 1;
    if (this.styleMenuOpen) this.renderStyleMenu();
    if (this.spriteMenuOpen) this.renderSpriteMenu();
  }

  private getAvailableSpriteTabs() {
    if (!this.spriteTabsCache) {
      this.spriteTabsCache = availableSpriteTabs(this.spriteCatalogCache);
    }
    return this.spriteTabsCache;
  }

  private getSubgroupsForTab(tabId: string) {
    let cached = this.spriteSubgroupsCache.get(tabId);
    if (!cached) {
      cached = groupSpritesForTab(this.spriteCatalogCache, tabId);
      this.spriteSubgroupsCache.set(tabId, cached);
    }
    return cached;
  }

  dispose(): void {
    this.listenerAbort.abort();
    clearTimeout(this.styleCloseTimer);
    clearTimeout(this.spriteCloseTimer);
    clearTimeout(this.calloutCloseTimer);
    if (this.jumpRailRafId) {
      cancelAnimationFrame(this.jumpRailRafId);
      this.jumpRailRafId = 0;
    }
    this.styleMenuObserver?.disconnect();
    this.spriteMenuObserver?.disconnect();
  }

  onSelectionChanged(): void {
    this.styleMenuPage = 1;
    this.styleMenuHighlight = 0;
    if (this.styleMenuOpen) this.renderStyleMenu();
    if (this.spriteMenuOpen) this.renderSpriteMenu();
  }

  openPicker(req: PickerOpenRequest): void {
    if (req.mode === 'style') {
      this.stylePickerMode = 'element';
      this.openStyleMenu(req.anchorRect);
    } else if (req.mode === 'style-parent') {
      this.stylePickerMode = 'style-parent';
      this.openStyleMenu(req.anchorRect);
    } else if (req.mode === 'sprite') {
      this.spritePickerMode = 'sprite';
      this.explicitInFileSprites = req.inFileSprites;
      this.openSpriteMenu(req.anchorRect);
    } else if (req.mode === 'extra-sprite') {
      this.spritePickerMode = 'extra-attr';
      this.explicitInFileSprites = req.inFileSprites;
      this.openSpriteMenu(req.anchorRect);
    } else if (req.mode === 'rich-text-icon') {
      this.spritePickerMode = 'rich-text';
      this.explicitInFileSprites = req.inFileSprites;
      this.openSpriteMenu(req.anchorRect);
    } else if (req.mode === 'font') {
      this.openFontMenu(req.anchorRect);
    } else if (req.mode === 'color') {
      this.openColorMenu(req.anchorRect);
    }
  }

  closeAll(returnFocus = false): void {
    if (this.styleMenuOpen) this.setStyleMenuOpen(false, undefined, returnFocus);
    if (this.spriteMenuOpen) this.setSpriteMenuOpen(false, undefined, returnFocus);
    if (this.fontMenuOpen) this.setFontMenuOpen(false, undefined, returnFocus);
    if (this.colorMenuOpen) this.setColorMenuOpen(false, undefined, returnFocus);
    this.hidePickerDocCallout();
  }

  openStyleMenu(anchorRect?: AnchorRectLike | null): void {
    this.setStyleMenuOpen(true, anchorRect);
  }

  closeStyleMenu(returnFocus = false): void {
    this.setStyleMenuOpen(false, undefined, returnFocus);
  }

  openSpriteMenu(anchorRect?: AnchorRectLike | null): void {
    this.setSpriteMenuOpen(true, anchorRect);
  }

  closeSpriteMenu(returnFocus = false): void {
    this.setSpriteMenuOpen(false, undefined, returnFocus);
  }

  openFontMenu(anchorRect?: AnchorRectLike | null): void {
    this.setFontMenuOpen(true, anchorRect);
  }

  closeFontMenu(returnFocus = false): void {
    this.setFontMenuOpen(false, undefined, returnFocus);
  }

  openColorMenu(anchorRect?: AnchorRectLike | null): void {
    this.setColorMenuOpen(true, anchorRect);
  }

  closeColorMenu(returnFocus = false): void {
    this.setColorMenuOpen(false, undefined, returnFocus);
  }

  handleResize(): void {
    if (this.styleMenuOpen) {
      this.positionFloatingPopover(
        this.styleMenuPopover,
        this.styleMenuAnchorRect ?? this.opts.resolveAnchorRect?.() ?? null,
        this.styleMenuExpanded,
        500,
        620,
      );
    }
    if (this.spriteMenuOpen) {
      this.positionFloatingPopover(
        this.spriteMenuPopover,
        this.spriteMenuAnchorRect ?? this.opts.resolveAnchorRect?.() ?? null,
        this.spriteMenuExpanded,
        720,
        680,
      );
      this.renderSpriteMenu(false);
    }
    this.syncPickerDocCallout();
  }

  private clearPickerLift(): void {
    this.activePickerLiftPx = 0;
    this.opts.setVerticalLift?.(0);
  }

  private computePickerLift(
    minHeightBelow: number,
    rawAnchor: AnchorRectLike | null,
  ): { finalAnchor: AnchorRectLike | null; shiftUp: number } {
    if (!rawAnchor || !this.opts.getScrollerRect || !this.opts.setVerticalLift) {
      return { finalAnchor: rawAnchor, shiftUp: 0 };
    }
    const curLift = this.opts.getVerticalLift?.() ?? 0;
    const baseAnchor: AnchorRectLike =
      curLift !== 0
        ? {
            left: rawAnchor.left,
            top: rawAnchor.top - curLift,
            right: rawAnchor.right,
            bottom: rawAnchor.bottom - curLift,
            width: rawAnchor.width,
            height: rawAnchor.height,
          }
        : rawAnchor;

    const gapBelow = 10;
    const margin = 12;
    const calloutH = this.pickerDocCallout.offsetHeight || 118;
    const scrollerRect = this.opts.getScrollerRect();
    if (!scrollerRect) return { finalAnchor: baseAnchor, shiftUp: 0 };

    const minAnchorTop = Math.max(scrollerRect.top + 10, calloutH + 14 + 8);
    const spaceBelow = window.innerHeight - baseAnchor.bottom - gapBelow - margin;
    const neededUp = Math.max(0, minHeightBelow - spaceBelow);
    const maxUp = Math.max(0, baseAnchor.top - minAnchorTop);
    const shiftUp = Math.round(Math.min(neededUp, maxUp));

    if (shiftUp >= 8) {
      return {
        finalAnchor: {
          left: baseAnchor.left,
          top: baseAnchor.top - shiftUp,
          right: baseAnchor.right,
          bottom: baseAnchor.bottom - shiftUp,
          width: baseAnchor.width,
          height: baseAnchor.height,
        },
        shiftUp,
      };
    }
    return { finalAnchor: baseAnchor, shiftUp: 0 };
  }

  private defaultContainerRect(): AnchorRectLike {
    if (this.opts.getExpandedContainerRect) {
      return this.opts.getExpandedContainerRect();
    }
    return {
      left: 0,
      top: 0,
      right: window.innerWidth,
      bottom: window.innerHeight,
      width: window.innerWidth,
      height: window.innerHeight,
    };
  }

  private positionFloatingPopover(
    popEl: HTMLElement,
    anchorRect: AnchorRectLike | null,
    expanded: boolean,
    compactWidth: number,
    compactHeight: number,
  ): void {
    popEl.classList.toggle('is-expanded', expanded);
    if (expanded) {
      const pad = 14;
      const gap = 6;
      const containerRect = this.defaultContainerRect();
      let top = containerRect.top + pad;
      if (anchorRect && containerRect.bottom - pad - (anchorRect.bottom + gap) >= 240) {
        top = Math.max(top, anchorRect.bottom + gap);
      }
      const height = Math.max(200, containerRect.bottom - pad - top);
      popEl.style.left = `${Math.round(containerRect.left + pad)}px`;
      popEl.style.top = `${Math.round(top)}px`;
      popEl.style.bottom = 'auto';
      popEl.style.width = `${Math.round(Math.max(280, containerRect.width - pad * 2))}px`;
      popEl.style.height = `${Math.round(height)}px`;
      popEl.style.maxHeight = 'none';
      return;
    }

    const margin = 12;
    const gap = 10;
    const popW = Math.min(compactWidth, window.innerWidth - margin * 2);
    popEl.style.width = `${Math.round(popW)}px`;

    if (!anchorRect) {
      // Unanchored overlay mode (used by VS Code Companion Webview): reserve top room when callout is visible.
      const calloutReserve = 120;
      const popH = Math.min(compactHeight, Math.max(260, window.innerHeight - calloutReserve - margin * 2));
      const left = Math.max(margin, (window.innerWidth - popW) / 2);
      const top = Math.max(calloutReserve, (window.innerHeight - popH) / 2);
      popEl.style.left = `${Math.round(left)}px`;
      popEl.style.top = `${Math.round(top)}px`;
      popEl.style.bottom = 'auto';
      popEl.style.height = `${Math.round(popH)}px`;
      popEl.style.maxHeight = `${Math.round(popH)}px`;
      return;
    }

    const left = Math.max(margin, Math.min(anchorRect.left, window.innerWidth - popW - margin));
    const spaceBelow = Math.floor(window.innerHeight - anchorRect.bottom - gap - margin);
    const spaceAbove = Math.floor(anchorRect.top - gap - margin);

    popEl.style.left = `${Math.round(left)}px`;
    if (this.activePickerLiftPx > 0 || spaceBelow >= 220 || spaceBelow >= spaceAbove) {
      const popH = Math.max(160, Math.min(compactHeight, spaceBelow));
      popEl.style.top = `${Math.round(anchorRect.bottom + gap)}px`;
      popEl.style.bottom = 'auto';
      popEl.style.height = `${Math.round(popH)}px`;
      popEl.style.maxHeight = `${Math.round(popH)}px`;
    } else {
      const popH = Math.max(160, Math.min(compactHeight, spaceAbove));
      popEl.style.top = 'auto';
      popEl.style.bottom = `${Math.round(window.innerHeight - anchorRect.top + gap)}px`;
      popEl.style.height = `${Math.round(popH)}px`;
      popEl.style.maxHeight = `${Math.round(popH)}px`;
    }
  }

  hidePickerDocCallout(): void {
    this.activePickerDocEntry = null;
    this.pickerDocCallout.classList.remove('is-open');
    clearTimeout(this.calloutCloseTimer);
    this.calloutCloseTimer = setTimeout(() => {
      if (!this.styleMenuOpen && !this.spriteMenuOpen) {
        this.pickerDocCallout.hidden = true;
        this.pickerDocCallout.style.setProperty('--picker-shift-y', '0px');
      }
    }, 400);
  }

  syncPickerDocCallout(): void {
    const { selectedElement } = this.opts.getState();
    const docsHidden = document.getElementById('docs-modal')?.hidden !== false;
    if ((!this.styleMenuOpen && !this.spriteMenuOpen) || !selectedElement || !docsHidden) {
      this.hidePickerDocCallout();
      return;
    }

    const anchor = this.styleMenuOpen ? this.styleMenuAnchorRect : this.spriteMenuAnchorRect;
    const lookupKey = this.styleMenuOpen
      ? (activeStyleTypeForSelection(selectedElement) ?? selectedElement.tag)
      : selectedElement.tag;
    const entry = lookupFactorioDoc(lookupKey) ?? lookupFactorioDoc(selectedElement.tag);
    if (!entry) {
      this.hidePickerDocCallout();
      return;
    }

    clearTimeout(this.calloutCloseTimer);
    const wasHidden = this.pickerDocCallout.hidden;
    this.activePickerDocEntry = entry;
    this.pickerDocTitle.textContent = entry.title;
    this.pickerDocSub.textContent = entry.subtitle;
    this.pickerDocBody.textContent = entry.summary;
    this.linkPickerDocExt.href = entry.url;
    this.pickerDocCallout.hidden = false;

    const calloutW = this.pickerDocCallout.offsetWidth || 360;
    const calloutH = this.pickerDocCallout.offsetHeight || 110;
    if (anchor) {
      const left = Math.max(12, Math.min(anchor.left, window.innerWidth - calloutW - 12));
      const top = Math.max(8, anchor.top - calloutH - 14);
      this.pickerDocCallout.style.left = `${Math.round(left)}px`;
      this.pickerDocCallout.style.top = `${Math.round(top)}px`;
    } else {
      const popEl = this.styleMenuOpen ? this.styleMenuPopover : this.spriteMenuPopover;
      const popRect = popEl.getBoundingClientRect();
      const left = Math.max(12, Math.min(popRect.left, window.innerWidth - calloutW - 12));
      const top = Math.max(8, popRect.top - calloutH - 8);
      this.pickerDocCallout.style.left = `${Math.round(left)}px`;
      this.pickerDocCallout.style.top = `${Math.round(top)}px`;
    }

    if (wasHidden) {
      this.pickerDocCallout.classList.remove('is-open');
      requestAnimationFrame(() => {
        if (this.styleMenuOpen || this.spriteMenuOpen) this.pickerDocCallout.classList.add('is-open');
      });
    } else {
      this.pickerDocCallout.classList.add('is-open');
    }
  }

  private applyPickedStyle(styleName: string, closeMenu = false): void {
    const state = this.opts.getState();
    if (this.stylePickerMode === 'style-parent' && state.selectedStyleDef) {
      const edit = applyStyleDefProp(
        state.source,
        state.selectedStyleDef,
        'parent',
        state.selectedStyleDef.parentValueStart,
        state.selectedStyleDef.parentValueEnd,
        styleName,
      );
      this.bridge.applyEdit({
        from: edit.from,
        to: edit.to,
        insert: edit.insert,
        nextCursor: edit.nextCursor,
        label: `Set parent="${styleName}"`,
      });
      this.bridge.showToast(`Set parent="${styleName}"`);
      if (closeMenu) this.setStyleMenuOpen(false, undefined, true);
      return;
    }

    if (!state.selectedElement) {
      void this.bridge.copyText(styleName, styleName);
      if (closeMenu) this.setStyleMenuOpen(false);
      return;
    }

    const edit = applyStyleToElement(state.source, state.selectedElement, styleName);
    this.bridge.applyEdit({
      from: edit.from,
      to: edit.to,
      insert: edit.insert,
      nextCursor: edit.nextCursor,
      label: `Applied "${styleName}" to <${state.selectedElement.tag}>`,
    });
    this.bridge.showToast(`Applied "${styleName}" to <${state.selectedElement.tag}>`);
    if (closeMenu) this.setStyleMenuOpen(false, undefined, true);
  }

  private applyPickedSprite(spritePath: string, closeMenu = false): void {
    const state = this.opts.getState();
    if (this.spritePickerMode === 'rich-text' && state.richTextCtx) {
      const at = Math.max(0, Math.min(state.richTextCtx.insertOffset, state.source.length));
      const inserted = `[img=${spritePath}]`;
      this.bridge.applyEdit({
        from: at,
        to: at,
        insert: inserted,
        nextCursor: at + inserted.length,
        label: `Inserted [img=${spritePath}]`,
      });
      this.bridge.showToast(`Inserted [img=${spritePath}]`);
      if (closeMenu) this.setSpriteMenuOpen(false, undefined, true);
      return;
    }

    if (this.spritePickerMode === 'extra-attr' && state.extraSpriteAttr) {
      const { valueStart, valueEnd, attrName } = state.extraSpriteAttr;
      this.bridge.applyEdit({
        from: valueStart,
        to: valueEnd,
        insert: spritePath,
        nextCursor: valueStart + spritePath.length,
        label: `Set ${attrName}="${spritePath}"`,
      });
      this.bridge.showToast(`Set ${attrName}="${spritePath}"`);
      if (closeMenu) this.setSpriteMenuOpen(false, undefined, true);
      return;
    }

    if (!state.selectedElement) {
      void this.bridge.copyText(spritePath, spritePath);
      if (closeMenu) this.setSpriteMenuOpen(false);
      return;
    }

    const edit = applySpriteToElement(state.source, state.selectedElement, spritePath);
    this.bridge.applyEdit({
      from: edit.from,
      to: edit.to,
      insert: edit.insert,
      nextCursor: edit.nextCursor,
      label: `Set sprite="${spritePath}" on <${state.selectedElement.tag}>`,
    });
    this.bridge.showToast(`Set sprite="${spritePath}" on <${state.selectedElement.tag}>`);
    if (closeMenu) this.setSpriteMenuOpen(false, undefined, true);
  }

  private syncStyleJumpRailActive(): void {
    if (this.styleMenuRail.hidden) return;
    const rows = this.styleMenuList.querySelectorAll<HTMLElement>('.style-row[data-alpha-letter]');
    if (!rows.length) return;
    const listTop = this.styleMenuList.getBoundingClientRect().top;
    let activeLetter = rows[0]!.dataset.alphaLetter ?? '';
    for (const r of rows) {
      if (r.getBoundingClientRect().top <= listTop + 28) {
        activeLetter = r.dataset.alphaLetter ?? activeLetter;
      } else {
        break;
      }
    }
    for (const tick of this.styleMenuRail.querySelectorAll<HTMLElement>('.style-jump-tick')) {
      tick.classList.toggle('active', tick.dataset.letter === activeLetter);
    }
  }

  private renderStyleJumpRail(alphaFirstRowByLetter: Map<string, HTMLElement>): void {
    if (alphaFirstRowByLetter.size < 3 || this.styleMenuSearch.value.trim()) {
      this.styleMenuRail.hidden = true;
      this.styleMenuRail.replaceChildren();
      return;
    }

    const jumpToLetter = (letter: string) => {
      const target = alphaFirstRowByLetter.get(letter);
      if (!target) return;
      target.scrollIntoView({ block: 'start', behavior: 'smooth' });
      for (const tick of this.styleMenuRail.querySelectorAll<HTMLElement>('.style-jump-tick')) {
        tick.classList.toggle('active', tick.dataset.letter === letter);
      }
    };

    const ticks = [...alphaFirstRowByLetter.keys()].map((letter) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'style-jump-tick';
      btn.dataset.letter = letter;
      btn.textContent = letter;
      btn.title = `Jump to ${letter}`;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        jumpToLetter(letter);
      });
      return btn;
    });

    this.styleMenuRail.replaceChildren(...ticks);
    this.styleMenuRail.hidden = false;
    this.syncStyleJumpRailActive();
  }

  private renderStyleMenu(): void {
    this.styleMenuObserver?.disconnect();
    const state = this.opts.getState();
    const all = getAllStyles(state.manifest, state.doc.styles);
    const sel = state.selectedElement;
    const query = this.styleMenuSearch.value.trim();

    const parentStyleType = this.stylePickerMode === 'style-parent' ? state.selectedStyleDef?.styleType ?? null : null;
    const filtered = filterAndRankStyles(all, this.styleMenuSearch.value, (s) => {
      if (parentStyleType) return s.type === parentStyleType;
      return !sel || isStyleCompatibleWithSelection(sel, s.type);
    });

    const hasMeaningfulPreview = filtered.some((entry) => isStylePreviewMeaningful(entry.type, entry.status));
    this.btnStyleMenuPreview.hidden = !hasMeaningfulPreview;
    this.btnStyleMenuPreview.textContent = this.styleMenuShowPreviews ? 'Hide preview' : 'Show preview';

    const currentEffective =
      this.stylePickerMode === 'style-parent'
        ? (state.selectedStyleDef?.parentValue ?? null)
        : (sel?.effectiveStyle ?? null);

    let pinnedCurrent: StyleEntry | null = null;
    let starredGroup: StyleEntry[] = [];
    let mainGroup: StyleEntry[] = filtered;

    if (currentEffective) {
      const curIdx = filtered.findIndex((s) => s.name === currentEffective);
      if (curIdx >= 0) {
        pinnedCurrent = filtered[curIdx]!;
        mainGroup = filtered.filter((_, i) => i !== curIdx);
      }
    }
    if (!query && this.starredStyles.size > 0) {
      starredGroup = mainGroup.filter((s) => this.starredStyles.has(s.name));
      mainGroup = mainGroup.filter((s) => !this.starredStyles.has(s.name));
    }
    const ordered = [
      ...(pinnedCurrent ? [pinnedCurrent] : []),
      ...starredGroup,
      ...mainGroup,
    ];

    const paged = paginate(ordered, this.styleMenuPage, PAGE_SIZE);
    this.styleMenuPage = paged.page;
    this.styleMenuVisibleItems = paged.items;
    if (this.styleMenuHighlight >= paged.items.length) {
      this.styleMenuHighlight = Math.max(0, paged.items.length - 1);
    }

    this.styleMenuCount.textContent = paged.total ? `${paged.start}-${paged.end} of ${paged.total}` : '0 styles';
    renderPager(
      this.styleMenuPager,
      this.styleMenuPrev,
      this.styleMenuPageLabel,
      this.styleMenuNext,
      paged.page,
      paged.totalPages,
    );

    if (!paged.items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No matching styles';
      this.styleMenuList.replaceChildren(empty);
      this.styleMenuRail.hidden = true;
      return;
    }

    const currentHtml = this.styleMenuShowPreviews
      ? buildCurrentStyleHtml(sel, currentEffective, state.doc, state.manifest)
      : null;

    this.styleMenuObserver =
      this.styleMenuShowPreviews && hasMeaningfulPreview
        ? makeStyleSwatchObserver(this.styleMenuList, sel, currentHtml, state.doc, state.manifest)
        : null;

    const nodes: HTMLElement[] = [];
    const alphaFirstRowByLetter = new Map<string, HTMLElement>();
    const showAlphaRail = !query && mainGroup.length > 12;
    let visibleOrdinal = 0;
    let emittedStarredDivider = false;
    let emittedAllDivider = false;

    const makeDivider = (label: string) => {
      const div = document.createElement('div');
      div.className = 'style-section-divider';
      div.textContent = label;
      return div;
    };

    paged.items.forEach((entry, idx) => {
      const isPinned = Boolean(pinnedCurrent && entry.name === pinnedCurrent.name);
      const isInStarred = !isPinned && !query && this.starredStyles.has(entry.name);

      if (isInStarred && !emittedStarredDivider) {
        emittedStarredDivider = true;
        nodes.push(makeDivider('Shortlist'));
      } else if (!isPinned && !isInStarred && (pinnedCurrent || emittedStarredDivider) && !emittedAllDivider) {
        emittedAllDivider = true;
        nodes.push(makeDivider('All styles'));
      }

      if (!isPinned) visibleOrdinal += 1;
      const compatSel = sel && isStyleCompatibleWithSelection(sel, entry.type) ? sel : null;
      const rowPreview = this.styleMenuShowPreviews && isStylePreviewMeaningful(entry.type, entry.status);
      const rowEl = createStyleRow(entry, {
        sel: compatSel,
        isCurrent: currentEffective === entry.name,
        isHighlighted: idx === this.styleMenuHighlight,
        showPreview: rowPreview,
        scopedMode: Boolean(sel),
        rowIndex: isPinned ? undefined : visibleOrdinal,
        isStarred: this.starredStyles.has(entry.name),
        onToggleStar: () => {
          if (this.starredStyles.has(entry.name)) this.starredStyles.delete(entry.name);
          else this.starredStyles.add(entry.name);
          this.saveStarredStyles();
          this.renderStyleMenu();
        },
        currentHtmlCache: compatSel ? currentHtml : null,
        observer: rowPreview ? this.styleMenuObserver : null,
        role: 'option',
        title: entry.name,
        onHover: () => {
          this.styleMenuHighlight = idx;
          this.styleMenuList.querySelectorAll('.style-row').forEach((r, rIdx) => {
            r.classList.toggle('is-highlighted', rIdx === idx);
          });
          this.opts.onTransientPreview?.(sel, { style: entry.name });
        },
        onClick: (e) => {
          if (e.shiftKey) {
            void this.bridge.copyText(entry.name, entry.name);
            return;
          }
          this.opts.onClearTransientPreview?.(true);
          this.applyPickedStyle(entry.name, true);
        },
      });

      if (showAlphaRail && !isPinned && !isInStarred) {
        const ch = entry.name[0]?.toUpperCase() ?? '#';
        const letter = /[A-Z]/.test(ch) ? ch : '#';
        rowEl.dataset.alphaLetter = letter;
        if (!alphaFirstRowByLetter.has(letter)) {
          alphaFirstRowByLetter.set(letter, rowEl);
        }
      }
      nodes.push(rowEl);
    });

    this.styleMenuList.replaceChildren(...nodes);
    this.renderStyleJumpRail(alphaFirstRowByLetter);
  }

  private syncStyleMenuExpandButton(): void {
    this.btnStyleMenuExpand.innerHTML = this.styleMenuExpanded ? COLLAPSE_ICON_SVG : EXPAND_ICON_SVG;
    const label = this.styleMenuExpanded ? 'Restore size' : 'Expand';
    this.btnStyleMenuExpand.title = label;
    this.btnStyleMenuExpand.setAttribute('aria-label', label);
    this.btnStyleMenuExpand.classList.toggle('btn-active', this.styleMenuExpanded);
  }

  private setStyleMenuOpen(open: boolean, anchorRect?: AnchorRectLike | null, returnFocus = false): void {
    clearTimeout(this.styleCloseTimer);
    this.styleMenuOpen = open;
    if (open) {
      if (this.spriteMenuOpen) this.setSpriteMenuOpen(false);
      if (this.fontMenuOpen) this.setFontMenuOpen(false);
      if (this.colorMenuOpen) this.setColorMenuOpen(false);
      this.styleMenuExpanded = false;
      this.syncStyleMenuExpandButton();
      this.styleMenuAnchorRect = anchorRect === undefined ? (this.opts.resolveAnchorRect?.() ?? null) : anchorRect;
      this.styleMenuPage = 1;
      this.styleMenuHighlight = 0;
      this.styleMenuPopover.hidden = false;
      this.styleMenuPopover.classList.remove('is-open');
      this.renderStyleMenu();
      const desiredMinHeight = Math.min(620, Math.max(480, Math.round(window.innerHeight * 0.68)));
      const { finalAnchor, shiftUp } = this.computePickerLift(desiredMinHeight, this.styleMenuAnchorRect);
      this.activePickerLiftPx = shiftUp;
      this.styleMenuAnchorRect = finalAnchor;
      this.styleMenuPopover.style.setProperty('--picker-shift-y', `${shiftUp}px`);
      this.pickerDocCallout.style.setProperty('--picker-shift-y', `${shiftUp}px`);
      this.positionFloatingPopover(this.styleMenuPopover, this.styleMenuAnchorRect, this.styleMenuExpanded, 500, 640);
      this.syncPickerDocCallout();
      void this.styleMenuPopover.offsetWidth;
      requestAnimationFrame(() => {
        if (!this.styleMenuOpen) return;
        this.opts.setVerticalLift?.(-shiftUp);
        this.styleMenuPopover.classList.add('is-open');
        this.pickerDocCallout.classList.add('is-open');
      });
      this.styleMenuSearch.focus({ preventScroll: true });
      this.styleMenuSearch.select();
    } else {
      this.opts.onClearTransientPreview?.(false);
      this.styleMenuPopover.classList.remove('is-open');
      this.styleCloseTimer = setTimeout(() => {
        if (!this.styleMenuOpen) {
          this.styleMenuPopover.hidden = true;
          this.styleMenuPopover.style.setProperty('--picker-shift-y', '0px');
        }
      }, 400);
      if (!this.spriteMenuOpen) this.clearPickerLift();
      this.hidePickerDocCallout();
      if (returnFocus) this.opts.onRequestEditorFocus?.();
    }
    this.opts.onVisibilityChange?.();
  }

  private syncSpriteMenuExpandButton(): void {
    this.btnSpriteMenuExpand.innerHTML = this.spriteMenuExpanded ? COLLAPSE_ICON_SVG : EXPAND_ICON_SVG;
    const label = this.spriteMenuExpanded ? 'Restore size' : 'Expand';
    this.btnSpriteMenuExpand.title = label;
    this.btnSpriteMenuExpand.setAttribute('aria-label', label);
    this.btnSpriteMenuExpand.classList.toggle('btn-active', this.spriteMenuExpanded);
  }

  private makeSpriteSlotButton(
    item: SpriteCatalogItem,
    currentSprite: string | null,
    labeled: boolean,
    observer: IntersectionObserver | null,
  ): HTMLButtonElement {
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.role = 'option';
    slot.className = 'sprite-slot';
    if (currentSprite === item.name) slot.classList.add('is-current');
    slot.dataset.sprite = item.name;
    slot.title = `${item.name} (${item.w}x${item.h})`;

    const thumb = document.createElement('span');
    thumb.className = 'sprite-slot-thumb';
    if (!item.file) {
      const icon = document.createElement('span');
      icon.className = `fui-icon ${item.class}`;
      thumb.appendChild(icon);
    }
    slot.appendChild(thumb);

    if (labeled) {
      const lbl = document.createElement('span');
      lbl.className = 'sprite-slot-label';
      lbl.textContent = item.abbrev;
      slot.appendChild(lbl);
    }

    const previewSprite = () => {
      this.spriteMenuFooter.textContent = `${item.name} · ${item.w}x${item.h}`;
      this.opts.onTransientPreview?.(this.opts.getState().selectedElement, { sprite: item.name });
    };
    slot.addEventListener('mouseenter', previewSprite);
    slot.addEventListener('focus', previewSprite);
    slot.addEventListener('click', (e) => {
      if (e.shiftKey) {
        void this.bridge.copyText(item.name, item.name);
        return;
      }
      this.opts.onClearTransientPreview?.(true);
      this.applyPickedSprite(item.name, true);
    });

    if (item.file) observer?.observe(slot);
    return slot;
  }

  private renderSpriteInFileBar(currentSprite: string | null, query: string): void {
    const state = this.opts.getState();
    const inFile = query ? [] : (this.explicitInFileSprites ?? collectSpritesInDoc(state.doc));
    if (!inFile.length) {
      this.spriteInFileBar.hidden = true;
      this.spriteInFileList.replaceChildren();
      return;
    }
    const active = state.provider;
    const isActive = () => this.opts.getState().provider === active;

    const btns = inFile.map((spritePath) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sprite-in-file-btn';
      if (spritePath === currentSprite) btn.classList.add('active');
      btn.title = spritePath;
      appendSpriteThumbNode(
        btn,
        spritePath,
        state.manifest,
        active,
        isActive,
        spritePath.split('/').pop()?.slice(0, 3) ?? '?',
      );
      btn.addEventListener('mouseenter', () => {
        this.spriteMenuFooter.textContent = spritePath;
        this.opts.onTransientPreview?.(this.opts.getState().selectedElement, { sprite: spritePath });
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.opts.onClearTransientPreview?.(true);
        this.applyPickedSprite(spritePath, true);
      });
      return btn;
    });
    this.spriteInFileList.replaceChildren(...btns);
    this.spriteInFileBar.hidden = false;
  }

  private currentSpriteForMode(state: PickerDocumentState): string | null {
    if (this.spritePickerMode === 'extra-attr') {
      return state.extraSpriteAttr?.currentValue ?? null;
    }
    return state.selectedElement?.currentSprite ?? null;
  }

  private renderSpriteMenu(scrollCurrentIntoView = false): void {
    this.spriteMenuObserver?.disconnect();
    this.spriteTabMoreMenu.hidden = true;
    this.btnSpriteTabMore.setAttribute('aria-expanded', 'false');

    const state = this.opts.getState();
    const sel = state.selectedElement;
    const currentSprite = this.currentSpriteForMode(state);
    const query = this.spriteMenuSearch.value.trim();
    this.renderSpriteInFileBar(currentSprite, query);

    const tabs = this.getAvailableSpriteTabs();
    if (tabs.length && !tabs.some((t) => t.tab.id === this.spriteMenuTab)) {
      this.spriteMenuTab = tabs[0]!.tab.id;
    }

    const active = state.provider;
    const isActive = () => this.opts.getState().provider === active;
    const hasImages = active.mode !== 'wireframe';
    const hideTabs = Boolean(query) || tabs.length <= 1;
    this.spriteMenuTabsBar.hidden = hideTabs;

    if (!hideTabs) {
      const tabButtons = tabs.map(({ tab, count, iconSprite }) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.role = 'tab';
        btn.className = 'sprite-tab-btn';
        btn.dataset.tabId = tab.id;
        const isTabActive = tab.id === this.spriteMenuTab;
        if (isTabActive) btn.classList.add('active');
        btn.setAttribute('aria-selected', isTabActive ? 'true' : 'false');
        btn.title = `${tab.label} (${count})`;

        if (iconSprite && hasImages) {
          const img = document.createElement('img');
          img.className = 'sprite-tab-icon';
          img.alt = '';
          void active.getIconUrl(iconSprite).then((url) => {
            if (url && isActive()) img.src = url;
          });
          btn.appendChild(img);
        }

        const labelSpan = document.createElement('span');
        labelSpan.textContent = tab.label;
        btn.appendChild(labelSpan);

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.spriteMenuTab = tab.id;
          this.spriteMenuSubgroup = subgroupIdForSprite(this.spriteCatalogCache, tab.id, currentSprite) ?? '';
          this.spriteMenuPage = 1;
          if (this.spriteMenuSearch.value) this.spriteMenuSearch.value = '';
          this.renderSpriteMenu(true);
        });
        return { btn, tab, count, iconSprite };
      });

      this.spriteTabMoreWrap.hidden = true;
      this.spriteMenuTabs.replaceChildren(...tabButtons.map((t) => t.btn));

      const barWidth = this.spriteMenuTabsBar.clientWidth - 16;
      let totalW = 0;
      let splitIdx = tabButtons.length;
      for (let i = 0; i < tabButtons.length; i++) {
        const w = tabButtons[i]!.btn.offsetWidth + (i > 0 ? 4 : 0);
        if (totalW + w > barWidth) {
          splitIdx = i;
          break;
        }
        totalW += w;
      }

      if (splitIdx < tabButtons.length) {
        const activeOverflow = tabButtons.slice(splitIdx).find((t) => t.tab.id === this.spriteMenuTab);
        const chevronReserve = activeOverflow ? 92 : 34;
        while (splitIdx > 1) {
          const used = tabButtons
            .slice(0, splitIdx)
            .reduce((acc, item, idx) => acc + item.btn.offsetWidth + (idx > 0 ? 4 : 0), 0);
          if (used + chevronReserve <= barWidth) break;
          splitIdx--;
        }

        const overflowEntries = tabButtons.slice(splitIdx);
        for (const item of overflowEntries) item.btn.remove();

        const selectedOverflow = overflowEntries.find((t) => t.tab.id === this.spriteMenuTab);
        this.btnSpriteTabMore.textContent = selectedOverflow ? `${selectedOverflow.tab.label} ▾` : '▾';
        this.btnSpriteTabMore.classList.toggle('active', Boolean(selectedOverflow));
        this.btnSpriteTabMore.title = selectedOverflow ? selectedOverflow.tab.label : 'More categories';

        const menuItems = overflowEntries.map(({ tab, count, iconSprite }) => {
          const mi = document.createElement('button');
          mi.type = 'button';
          mi.role = 'menuitem';
          mi.className = 'sprite-tab-more-item';
          if (tab.id === this.spriteMenuTab) mi.classList.add('active');

          if (iconSprite && hasImages) {
            const img = document.createElement('img');
            img.className = 'sprite-tab-icon';
            img.alt = '';
            void active.getIconUrl(iconSprite).then((url) => {
              if (url && isActive()) img.src = url;
            });
            mi.appendChild(img);
          }
          const lbl = document.createElement('span');
          lbl.textContent = `${tab.label} (${count})`;
          mi.appendChild(lbl);

          mi.addEventListener('click', (e) => {
            e.stopPropagation();
            this.spriteMenuTab = tab.id;
            this.spriteMenuSubgroup = subgroupIdForSprite(this.spriteCatalogCache, tab.id, currentSprite) ?? '';
            this.spriteMenuPage = 1;
            this.spriteTabMoreMenu.hidden = true;
            this.btnSpriteTabMore.setAttribute('aria-expanded', 'false');
            this.renderSpriteMenu(true);
          });
          return mi;
        });
        this.spriteTabMoreMenu.replaceChildren(...menuItems);
        this.spriteTabMoreWrap.hidden = false;
      }
    }

    this.spriteMenuObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const slot = entry.target as HTMLElement;
          const sprite = slot.dataset.sprite;
          if (!sprite) continue;
          this.spriteMenuObserver?.unobserve(slot);
          void active.getIconUrl(sprite).then((url) => {
            if (!url || !isActive()) return;
            const img = document.createElement('img');
            img.src = url;
            img.alt = sprite;
            const thumb = slot.querySelector('.sprite-slot-thumb');
            if (thumb) thumb.replaceChildren(img);
          });
        }
      },
      { root: this.spriteMenuBody, rootMargin: '120px' },
    );

    const labeled = !hasImages;

    if (query) {
      this.spriteMenuSubtabs.hidden = true;
      const matched = searchSpriteCatalog(this.spriteCatalogCache, query);
      const paged = paginate(matched, this.spriteMenuPage, PAGE_SIZE);
      this.spriteMenuPage = paged.page;
      this.spriteMenuVisibleItems = paged.items;

      this.spriteMenuCount.textContent = paged.total ? `${paged.start}-${paged.end} of ${paged.total}` : '0 sprites';
      renderPager(
        this.spriteMenuPager,
        this.spriteMenuPrev,
        this.spriteMenuPageLabel,
        this.spriteMenuNext,
        paged.page,
        paged.totalPages,
      );

      if (!paged.items.length) {
        const empty = document.createElement('div');
        empty.className = 'empty-state';
        empty.textContent = 'No matching sprites';
        this.spriteMenuBody.replaceChildren(empty);
        return;
      }

      const grid = document.createElement('div');
      grid.className = labeled ? 'sprite-slot-grid is-labeled' : 'sprite-slot-grid';
      for (const item of paged.items) {
        grid.appendChild(this.makeSpriteSlotButton(item, currentSprite, labeled, this.spriteMenuObserver));
      }
      this.spriteMenuBody.replaceChildren(grid);
      this.spriteMenuBody.scrollTop = 0;
      return;
    }

    const subgroups = this.getSubgroupsForTab(this.spriteMenuTab);
    if (subgroups.length && !subgroups.some((g) => g.id === this.spriteMenuSubgroup)) {
      this.spriteMenuSubgroup =
        subgroupIdForSprite(this.spriteCatalogCache, this.spriteMenuTab, currentSprite) ?? subgroups[0]!.id;
    }

    if (subgroups.length > 1) {
      this.spriteMenuSubtabs.hidden = false;
      const subBtns = subgroups.map((group) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.role = 'tab';
        btn.className = 'sprite-subtab-btn';
        const isGroupActive = group.id === this.spriteMenuSubgroup;
        if (isGroupActive) btn.classList.add('active');
        btn.setAttribute('aria-selected', isGroupActive ? 'true' : 'false');
        btn.title = `${group.label} (${group.items.length})`;
        btn.setAttribute('aria-label', group.label);

        if (group.iconSprite && hasImages) {
          const img = document.createElement('img');
          img.alt = group.label;
          void active.getIconUrl(group.iconSprite).then((url) => {
            if (url && isActive()) img.src = url;
          });
          btn.appendChild(img);
        } else {
          const abbr = document.createElement('span');
          abbr.className = 'sprite-subtab-fallback';
          abbr.textContent = group.label.slice(0, 3);
          btn.appendChild(abbr);
        }

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.spriteMenuSubgroup = group.id;
          this.spriteMenuPage = 1;
          this.renderSpriteMenu(true);
        });
        return btn;
      });
      this.spriteMenuSubtabs.replaceChildren(...subBtns);
    } else {
      this.spriteMenuSubtabs.hidden = true;
      this.spriteMenuSubtabs.replaceChildren();
    }

    const activeGroup = subgroups.find((g) => g.id === this.spriteMenuSubgroup) ?? subgroups[0];
    const groupItems = activeGroup ? activeGroup.items : [];

    if (scrollCurrentIntoView && currentSprite) {
      const curIdx = groupItems.findIndex((i) => i.name === currentSprite);
      if (curIdx >= 0) {
        this.spriteMenuPage = Math.floor(curIdx / PAGE_SIZE) + 1;
      }
    }

    const paged = paginate(groupItems, this.spriteMenuPage, PAGE_SIZE);
    this.spriteMenuPage = paged.page;
    this.spriteMenuVisibleItems = paged.items;

    const groupLabel = activeGroup ? activeGroup.label : 'Sprites';
    this.spriteMenuCount.textContent = paged.total
      ? `${groupLabel} · ${paged.start}-${paged.end} of ${paged.total}`
      : '0 sprites';
    renderPager(
      this.spriteMenuPager,
      this.spriteMenuPrev,
      this.spriteMenuPageLabel,
      this.spriteMenuNext,
      paged.page,
      paged.totalPages,
    );

    if (!paged.items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No matching sprites';
      this.spriteMenuBody.replaceChildren(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = labeled ? 'sprite-slot-grid is-labeled' : 'sprite-slot-grid';
    for (const item of paged.items) {
      grid.appendChild(this.makeSpriteSlotButton(item, currentSprite, labeled, this.spriteMenuObserver));
    }

    this.spriteMenuBody.replaceChildren(grid);
    this.spriteMenuFooter.textContent = currentSprite ?? '\u00A0';

    if (scrollCurrentIntoView) {
      const currentSlot = this.spriteMenuBody.querySelector<HTMLElement>('.sprite-slot.is-current');
      if (currentSlot) {
        currentSlot.scrollIntoView({ block: 'center' });
      } else {
        this.spriteMenuBody.scrollTop = 0;
      }
    } else {
      this.spriteMenuBody.scrollTop = 0;
    }
  }

  private setSpriteMenuOpen(open: boolean, anchorRect?: AnchorRectLike | null, returnFocus = false): void {
    clearTimeout(this.spriteCloseTimer);
    this.spriteMenuOpen = open;
    if (open) {
      if (this.styleMenuOpen) this.setStyleMenuOpen(false);
      if (this.fontMenuOpen) this.setFontMenuOpen(false);
      if (this.colorMenuOpen) this.setColorMenuOpen(false);
      this.spriteMenuExpanded = false;
      this.syncSpriteMenuExpandButton();
      this.spriteMenuAnchorRect = anchorRect === undefined ? (this.opts.resolveAnchorRect?.() ?? null) : anchorRect;
      this.spriteMenuSearch.value = '';
      this.spriteMenuPage = 1;
      const curSprite = this.currentSpriteForMode(this.opts.getState());
      this.spriteMenuTab = tabIdForSprite(curSprite);
      this.spriteMenuSubgroup = subgroupIdForSprite(this.spriteCatalogCache, this.spriteMenuTab, curSprite) ?? '';
      this.spriteMenuPopover.hidden = false;
      this.spriteMenuPopover.classList.remove('is-open');
      const desiredMinHeight = Math.min(640, Math.max(500, Math.round(window.innerHeight * 0.68)));
      const { finalAnchor, shiftUp } = this.computePickerLift(desiredMinHeight, this.spriteMenuAnchorRect);
      this.activePickerLiftPx = shiftUp;
      this.spriteMenuAnchorRect = finalAnchor;
      this.spriteMenuPopover.style.setProperty('--picker-shift-y', `${shiftUp}px`);
      this.pickerDocCallout.style.setProperty('--picker-shift-y', `${shiftUp}px`);
      this.positionFloatingPopover(this.spriteMenuPopover, this.spriteMenuAnchorRect, this.spriteMenuExpanded, 720, 680);
      this.syncPickerDocCallout();
      this.renderSpriteMenu(true);
      void this.spriteMenuPopover.offsetWidth;
      requestAnimationFrame(() => {
        if (!this.spriteMenuOpen) return;
        this.opts.setVerticalLift?.(-shiftUp);
        this.spriteMenuPopover.classList.add('is-open');
        this.pickerDocCallout.classList.add('is-open');
      });
      this.spriteMenuSearch.focus({ preventScroll: true });
    } else {
      this.explicitInFileSprites = null;
      this.opts.onClearTransientPreview?.(false);
      this.spriteMenuPopover.classList.remove('is-open');
      this.spriteCloseTimer = setTimeout(() => {
        if (!this.spriteMenuOpen) {
          this.spriteMenuPopover.hidden = true;
          this.spriteMenuPopover.style.setProperty('--picker-shift-y', '0px');
        }
      }, 400);
      if (!this.styleMenuOpen) this.clearPickerLift();
      this.hidePickerDocCallout();
      if (returnFocus) this.opts.onRequestEditorFocus?.();
    }
    this.opts.onVisibilityChange?.();
  }

  private renderFontMenu(): void {
    const query = this.fontMenuSearch.value.trim().toLowerCase();
    const currentFont = this.opts.getState().selectedStyleDef?.fontValue ?? null;
    const matches = FACTORIO_FONTS.filter((f) => !query || f.name.toLowerCase().includes(query));
    const rows = matches.map((f) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'font-picker-row';
      if (f.name === currentFont) btn.classList.add('is-current');
      const sample = document.createElement('span');
      sample.textContent = f.name;
      sample.style.fontSize = f.sampleSize;
      if (f.bold) sample.style.fontWeight = '700';
      btn.appendChild(sample);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const { source, selectedStyleDef } = this.opts.getState();
        if (!selectedStyleDef) return;
        const edit = applyStyleDefProp(
          source,
          selectedStyleDef,
          'font',
          selectedStyleDef.fontValueStart,
          selectedStyleDef.fontValueEnd,
          f.name,
        );
        this.bridge.applyEdit({
          from: edit.from,
          to: edit.to,
          insert: edit.insert,
          nextCursor: edit.nextCursor,
          label: `Set font="${f.name}"`,
        });
        this.setFontMenuOpen(false, undefined, true);
        this.bridge.showToast(`Set font="${f.name}"`);
      });
      return btn;
    });
    this.fontMenuList.replaceChildren(...rows);
  }

  private setFontMenuOpen(open: boolean, anchorRect?: AnchorRectLike | null, returnFocus = false): void {
    this.fontMenuOpen = open;
    if (open) {
      if (this.styleMenuOpen) this.setStyleMenuOpen(false);
      if (this.spriteMenuOpen) this.setSpriteMenuOpen(false);
      if (this.colorMenuOpen) this.setColorMenuOpen(false);
      this.fontMenuSearch.value = '';
      this.renderFontMenu();
      this.fontMenuPopover.hidden = false;
      const anchor = anchorRect === undefined ? (this.opts.resolveAnchorRect?.() ?? null) : anchorRect;
      this.positionFloatingPopover(this.fontMenuPopover, anchor, false, 340, 380);
      requestAnimationFrame(() => {
        if (this.fontMenuOpen) this.fontMenuPopover.classList.add('is-open');
      });
      this.fontMenuSearch.focus({ preventScroll: true });
    } else {
      this.fontMenuPopover.classList.remove('is-open');
      this.fontMenuPopover.hidden = true;
      if (returnFocus) this.opts.onRequestEditorFocus?.();
    }
    this.opts.onVisibilityChange?.();
  }

  private applyColorRgb(rgb: string): void {
    const { source, selectedStyleDef } = this.opts.getState();
    if (!selectedStyleDef) return;
    const edit = applyStyleDefProp(
      source,
      selectedStyleDef,
      selectedStyleDef.colorAttrName,
      selectedStyleDef.colorValueStart,
      selectedStyleDef.colorValueEnd,
      rgb,
    );
    this.bridge.applyEdit({
      from: edit.from,
      to: edit.to,
      insert: edit.insert,
      nextCursor: edit.nextCursor,
      label: `Set ${selectedStyleDef.colorAttrName}="${rgb}"`,
    });
    this.setColorMenuOpen(false, undefined, true);
    this.bridge.showToast(`Set ${selectedStyleDef.colorAttrName}="${rgb}"`);
  }

  private renderColorMenu(): void {
    const swatches = FACTORIO_UI_COLORS.map((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch-btn';
      const dot = document.createElement('span');
      dot.className = 'color-swatch-dot';
      dot.style.backgroundColor = c.hex;
      const lbl = document.createElement('span');
      lbl.textContent = c.label;
      btn.append(dot, lbl);
      btn.title = `${c.label} (${c.rgb})`;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.applyColorRgb(c.rgb);
      });
      return btn;
    });
    this.colorPaletteGrid.replaceChildren(...swatches);
  }

  private setColorMenuOpen(open: boolean, anchorRect?: AnchorRectLike | null, returnFocus = false): void {
    this.colorMenuOpen = open;
    if (open) {
      if (this.styleMenuOpen) this.setStyleMenuOpen(false);
      if (this.spriteMenuOpen) this.setSpriteMenuOpen(false);
      if (this.fontMenuOpen) this.setFontMenuOpen(false);
      this.renderColorMenu();
      this.colorMenuPopover.hidden = false;
      const anchor = anchorRect === undefined ? (this.opts.resolveAnchorRect?.() ?? null) : anchorRect;
      this.positionFloatingPopover(this.colorMenuPopover, anchor, false, 340, 260);
      requestAnimationFrame(() => {
        if (this.colorMenuOpen) this.colorMenuPopover.classList.add('is-open');
      });
    } else {
      this.colorMenuPopover.classList.remove('is-open');
      this.colorMenuPopover.hidden = true;
      if (returnFocus) this.opts.onRequestEditorFocus?.();
    }
    this.opts.onVisibilityChange?.();
  }

  private wireEvents(): void {
    this.btnPickerDocRef.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.activePickerDocEntry) this.opts.onOpenDocs?.(this.activePickerDocEntry);
    });

    this.btnStyleMenuPreview.addEventListener('click', () => {
      this.styleMenuShowPreviews = !this.styleMenuShowPreviews;
      this.renderStyleMenu();
      this.styleMenuSearch.focus();
    });

    this.btnStyleMenuExpand.addEventListener('click', () => {
      this.styleMenuExpanded = !this.styleMenuExpanded;
      this.syncStyleMenuExpandButton();
      this.positionFloatingPopover(
        this.styleMenuPopover,
        this.styleMenuAnchorRect ?? this.opts.resolveAnchorRect?.() ?? null,
        this.styleMenuExpanded,
        500,
        620,
      );
      const populatedSlots: HTMLElement[] = [];
      for (const slot of this.styleMenuList.querySelectorAll<HTMLElement>('[data-swatch-role]')) {
        if (slot.innerHTML) populatedSlots.push(slot);
      }
      fitSwatchSlots(populatedSlots);
      this.syncPickerDocCallout();
      this.styleMenuSearch.focus();
    });

    this.btnSpriteMenuExpand.addEventListener('click', () => {
      this.spriteMenuExpanded = !this.spriteMenuExpanded;
      this.syncSpriteMenuExpandButton();
      this.positionFloatingPopover(
        this.spriteMenuPopover,
        this.spriteMenuAnchorRect ?? this.opts.resolveAnchorRect?.() ?? null,
        this.spriteMenuExpanded,
        720,
        680,
      );
      this.renderSpriteMenu(false);
      this.syncPickerDocCallout();
      this.spriteMenuSearch.focus();
    });

    this.styleMenuPopover.addEventListener('click', (e) => e.stopPropagation());
    this.pickerDocCallout.addEventListener('click', (e) => e.stopPropagation());
    this.spriteMenuPopover.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.spriteTabMoreWrap.contains(e.target as Node)) {
        this.spriteTabMoreMenu.hidden = true;
        this.btnSpriteTabMore.setAttribute('aria-expanded', 'false');
      }
    });

    this.btnSpriteTabMore.addEventListener('click', (e) => {
      e.stopPropagation();
      const nextOpen = this.spriteTabMoreMenu.hidden;
      this.spriteTabMoreMenu.hidden = !nextOpen;
      this.btnSpriteTabMore.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
    });

    this.spriteMenuSearch.addEventListener('input', () => {
      this.spriteMenuPage = 1;
      this.renderSpriteMenu();
    });

    this.spriteMenuSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.setSpriteMenuOpen(false, undefined, true);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const first = this.spriteMenuVisibleItems[0];
        if (first) this.applyPickedSprite(first.name, true);
      }
    });

    this.spriteMenuPrev.addEventListener('click', () => {
      if (this.spriteMenuPage > 1) {
        this.spriteMenuPage--;
        this.renderSpriteMenu();
      }
    });

    this.spriteMenuNext.addEventListener('click', () => {
      this.spriteMenuPage++;
      this.renderSpriteMenu();
    });

    this.styleMenuSearch.addEventListener('input', () => {
      this.styleMenuPage = 1;
      this.styleMenuHighlight = 0;
      this.renderStyleMenu();
    });

    this.styleMenuSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.setStyleMenuOpen(false, undefined, true);
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.styleMenuVisibleItems.length) {
          const step = e.key === 'ArrowDown' ? 1 : -1;
          this.styleMenuHighlight =
            (this.styleMenuHighlight + step + this.styleMenuVisibleItems.length) % this.styleMenuVisibleItems.length;
          const rows = this.styleMenuList.querySelectorAll<HTMLElement>('.style-row');
          rows.forEach((r, rIdx) => r.classList.toggle('is-highlighted', rIdx === this.styleMenuHighlight));
          rows[this.styleMenuHighlight]?.scrollIntoView({ block: 'nearest' });
          const target = this.styleMenuVisibleItems[this.styleMenuHighlight];
          if (target) {
            this.opts.onTransientPreview?.(this.opts.getState().selectedElement, { style: target.name });
          }
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const target = this.styleMenuVisibleItems[this.styleMenuHighlight];
        if (target) {
          this.opts.onClearTransientPreview?.(true);
          this.applyPickedStyle(target.name, true);
        }
      }
    });

    this.styleMenuList.addEventListener('mouseleave', () => this.opts.onClearTransientPreview?.(false));
    this.styleMenuList.addEventListener(
      'scroll',
      () => {
        if (this.jumpRailRafId) return;
        this.jumpRailRafId = requestAnimationFrame(() => {
          this.jumpRailRafId = 0;
          this.syncStyleJumpRailActive();
        });
      },
      { passive: true },
    );
    this.spriteMenuBody.addEventListener('mouseleave', () => this.opts.onClearTransientPreview?.(false));
    this.spriteInFileList.addEventListener('mouseleave', () => this.opts.onClearTransientPreview?.(false));

    this.styleMenuPrev.addEventListener('click', () => {
      if (this.styleMenuPage > 1) {
        this.styleMenuPage--;
        this.styleMenuHighlight = 0;
        this.renderStyleMenu();
        this.styleMenuList.scrollTop = 0;
      }
    });

    this.styleMenuNext.addEventListener('click', () => {
      this.styleMenuPage++;
      this.styleMenuHighlight = 0;
      this.renderStyleMenu();
      this.styleMenuList.scrollTop = 0;
    });

    this.fontMenuPopover.addEventListener('click', (e) => e.stopPropagation());
    this.fontMenuSearch.addEventListener('input', () => this.renderFontMenu());
    this.fontMenuSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.setFontMenuOpen(false, undefined, true);
      }
    });

    this.colorMenuPopover.addEventListener('click', (e) => e.stopPropagation());
    this.colorCustomInput.addEventListener('input', () => {
      this.colorCustomRgb.textContent = hexToFactorioRgb(this.colorCustomInput.value);
    });
    this.btnColorApply.addEventListener('click', (e) => {
      e.stopPropagation();
      this.applyColorRgb(hexToFactorioRgb(this.colorCustomInput.value));
    });

    document.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        if (this.opts.isOutsideClickIgnored?.(target)) return;
        if (this.fontMenuOpen && !this.fontMenuPopover.contains(target)) this.setFontMenuOpen(false);
        if (this.colorMenuOpen && !this.colorMenuPopover.contains(target)) this.setColorMenuOpen(false);
        if (
          this.styleMenuOpen &&
          !this.styleMenuPopover.contains(target) &&
          !this.pickerDocCallout.contains(target)
        ) {
          this.setStyleMenuOpen(false);
        }
        if (
          this.spriteMenuOpen &&
          !this.spriteMenuPopover.contains(target) &&
          !this.pickerDocCallout.contains(target)
        ) {
          this.setSpriteMenuOpen(false);
        }
      },
      { signal: this.listenerAbort.signal },
    );
  }
}
