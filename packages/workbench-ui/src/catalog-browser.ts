// Portable Icons and Styles catalog browser controller shared by Browser and VS Code Webview hosts.
import type { BlueprintDocument } from '@echochamber/factorio-menu-designer';
import {
  PAGE_SIZE,
  abbreviateIconPath,
  applyStyleToElement,
  formatIconCategoryLabel,
  fuzzyScoreAny,
  isStyleCompatibleWithSelection,
  isStylePreviewMeaningful,
  paginate,
  type FactorioDocEntry,
  type SelectedElement,
  type WorkbenchHostBridge,
} from '@factorio-menu-designer/editor-core';
import type { AssetProvider, PackManifestLite } from './assets.js';
import {
  activeStyleTypeForSelection,
  buildCurrentStyleHtml,
  byId,
  createStyleRow,
  filterAndRankStyles,
  getAllStyles,
  makeStyleSwatchObserver,
  renderPager,
} from './shared-ui.js';

export interface CatalogBrowserState {
  source: string;
  doc: BlueprintDocument;
  manifest: PackManifestLite;
  provider: AssetProvider;
  selectedElement: SelectedElement | null;
}

export interface CatalogBrowserOptions {
  bridge: WorkbenchHostBridge;
  getState: () => CatalogBrowserState;
  onOpenDocs?: (entryOrId: FactorioDocEntry | string) => void;
}

export class CatalogBrowserController {
  private readonly bridge: WorkbenchHostBridge;
  private readonly opts: CatalogBrowserOptions;

  private readonly iconSearchEl = byId<HTMLInputElement>('icon-search');
  private readonly iconCatEl = byId<HTMLSelectElement>('icon-cat');
  private readonly iconCountEl = byId<HTMLSpanElement>('icon-count');
  private readonly iconPagerEl = byId<HTMLDivElement>('icon-pager');
  private readonly iconPrevBtn = byId<HTMLButtonElement>('icon-prev');
  private readonly iconPageLabel = byId<HTMLSpanElement>('icon-page');
  private readonly iconNextBtn = byId<HTMLButtonElement>('icon-next');
  private readonly iconGridEl = byId<HTMLDivElement>('icon-grid');

  private readonly styleSelectionBar = byId<HTMLDivElement>('style-selection-bar');
  private readonly styleSelectionLabel = byId<HTMLSpanElement>('style-selection-label');
  private readonly btnStyleTabDoc = byId<HTMLButtonElement>('btn-style-tab-doc');
  private readonly btnStyleMatch = byId<HTMLButtonElement>('btn-style-match');
  private readonly styleSearchEl = byId<HTMLInputElement>('style-search');
  private readonly styleTypeEl = byId<HTMLSelectElement>('style-type');
  private readonly styleCountEl = byId<HTMLSpanElement>('style-count');
  private readonly stylePagerEl = byId<HTMLDivElement>('style-pager');
  private readonly stylePrevBtn = byId<HTMLButtonElement>('style-prev');
  private readonly stylePageLabel = byId<HTMLSpanElement>('style-page');
  private readonly styleNextBtn = byId<HTMLButtonElement>('style-next');
  private readonly styleListEl = byId<HTMLDivElement>('style-list');

  private iconPage = 1;
  private styleListPage = 1;
  private styleListMatchSelected = true;
  private iconObserver: IntersectionObserver | null = null;
  private styleListObserver: IntersectionObserver | null = null;

  constructor(opts: CatalogBrowserOptions) {
    this.bridge = opts.bridge;
    this.opts = opts;
    this.wireEvents();
  }

  getIconSearchInput(): HTMLInputElement {
    return this.iconSearchEl;
  }

  getStyleSearchInput(): HTMLInputElement {
    return this.styleSearchEl;
  }

  populate(): void {
    const { manifest, doc } = this.opts.getState();
    const icons = Object.entries(manifest.icons);
    const catCounts = new Map<string, number>();
    for (const [name] of icons) {
      const cat = name.includes('/') ? name.split('/')[0]! : 'sprite';
      catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
    }
    const cats = [...catCounts.keys()].sort();
    this.iconCatEl.replaceChildren(
      new Option(`All (${icons.length})`, ''),
      ...cats.map((c) => new Option(formatIconCategoryLabel(c, catCounts.get(c)!), c)),
    );

    const styles = getAllStyles(manifest, doc.styles);
    const typeCounts = new Map<string, number>();
    for (const s of styles) {
      typeCounts.set(s.type, (typeCounts.get(s.type) ?? 0) + 1);
    }
    const types = [...typeCounts.keys()].sort();
    this.styleTypeEl.replaceChildren(
      new Option(`All types (${styles.length})`, ''),
      ...types.map((t) => new Option(`${t} (${typeCounts.get(t)!})`, t)),
    );

    this.iconPage = 1;
    this.styleListPage = 1;
    this.updateStyleSelectionBar();
    this.renderIconGrid();
    this.renderStyleList();
  }

  onSelectionChanged(): void {
    this.styleListPage = 1;
    this.updateStyleSelectionBar();
    this.renderStyleList();
  }

  updateStyleSelectionBar(): void {
    const { selectedElement } = this.opts.getState();
    if (selectedElement) {
      const expectedType = activeStyleTypeForSelection(selectedElement)!;
      const styleNote = selectedElement.currentStyle ?? selectedElement.effectiveStyle;
      this.styleSelectionBar.hidden = false;
      this.styleSelectionLabel.innerHTML = '';
      const tagStrong = document.createElement('strong');
      tagStrong.textContent = `<${selectedElement.tag}>`;
      const rest = document.createTextNode(` · ${styleNote}`);
      this.styleSelectionLabel.append(tagStrong, rest);

      this.btnStyleTabDoc.hidden = false;
      this.btnStyleTabDoc.title = `${expectedType} reference`;
      this.btnStyleMatch.hidden = false;
      this.btnStyleMatch.classList.toggle('btn-active', this.styleListMatchSelected);
      this.btnStyleMatch.textContent = this.styleListMatchSelected ? 'Compatible' : 'All';
    } else {
      this.styleSelectionBar.hidden = true;
      this.styleSelectionLabel.textContent = '';
      this.btnStyleTabDoc.hidden = true;
      this.btnStyleMatch.hidden = true;
    }
  }

  renderIconGrid(): void {
    this.iconObserver?.disconnect();
    const { manifest, provider } = this.opts.getState();
    const query = this.iconSearchEl.value.trim();
    const cat = this.iconCatEl.value;
    const all = Object.entries(manifest.icons).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    const ranked: { name: string; abbrev: string; info: PackManifestLite['icons'][string]; score: number }[] = [];
    for (const [name, info] of all) {
      const itemCat = name.includes('/') ? name.split('/')[0]! : 'sprite';
      if (cat && itemCat !== cat) continue;
      const abbrev = abbreviateIconPath(name);
      const score = query ? fuzzyScoreAny(query, [abbrev, name, info.class]) : 0;
      if (score === null) continue;
      ranked.push({ name, abbrev, info, score });
    }
    if (query) {
      ranked.sort((a, b) => b.score - a.score || (a.name < b.name ? -1 : 1));
    }

    const paged = paginate(ranked, this.iconPage, PAGE_SIZE);
    this.iconPage = paged.page;

    this.iconCountEl.textContent = paged.total ? `${paged.start}-${paged.end} of ${paged.total}` : '0 icons';
    renderPager(this.iconPagerEl, this.iconPrevBtn, this.iconPageLabel, this.iconNextBtn, paged.page, paged.totalPages);

    if (!paged.items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No matching icons';
      this.iconGridEl.replaceChildren(empty);
      return;
    }

    const active = provider;
    const isActive = () => this.opts.getState().provider === active;
    this.iconObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const tile = entry.target as HTMLElement;
          const sprite = tile.dataset.sprite;
          if (!sprite) continue;
          this.iconObserver?.unobserve(tile);
          void active.getIconUrl(sprite).then((url) => {
            if (!url || !isActive()) return;
            const img = document.createElement('img');
            img.src = url;
            img.alt = sprite;
            const thumb = tile.querySelector('.icon-thumb');
            if (thumb) thumb.replaceChildren(img);
          });
        }
      },
      { root: this.iconGridEl, rootMargin: '120px' },
    );

    const nodes = paged.items.map(({ name, abbrev, info }) => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'icon-tile';
      tile.dataset.sprite = name;
      tile.title = `${name} (${info.w}x${info.h})`;

      const thumb = document.createElement('div');
      thumb.className = 'icon-thumb';
      if (!info.file) {
        const span = document.createElement('span');
        span.className = `fui-icon ${info.class}`;
        thumb.appendChild(span);
      }

      const code = document.createElement('code');
      code.textContent = abbrev;
      tile.append(thumb, code);
      tile.addEventListener('click', (e) => {
        const text = e.shiftKey ? name : `<fui-sprite-button sprite="${name}" />`;
        void this.bridge.copyText(text, name);
      });
      if (info.file) this.iconObserver?.observe(tile);
      return tile;
    });

    this.iconGridEl.replaceChildren(...nodes);
    this.iconGridEl.scrollTop = 0;
  }

  renderStyleList(): void {
    this.styleListObserver?.disconnect();
    const { source, doc, manifest, selectedElement: sel } = this.opts.getState();
    const all = getAllStyles(manifest, doc.styles);
    const typeFilter = this.styleTypeEl.value;
    const matchSelected = Boolean(sel && this.styleListMatchSelected && !typeFilter);

    const filtered = filterAndRankStyles(all, this.styleSearchEl.value, (s) => {
      if (typeFilter) return s.type === typeFilter;
      if (matchSelected) return isStyleCompatibleWithSelection(sel!, s.type);
      return true;
    });

    const paged = paginate(filtered, this.styleListPage, PAGE_SIZE);
    this.styleListPage = paged.page;

    this.styleCountEl.textContent = paged.total ? `${paged.start}-${paged.end} of ${paged.total}` : '0 styles';
    renderPager(
      this.stylePagerEl,
      this.stylePrevBtn,
      this.stylePageLabel,
      this.styleNextBtn,
      paged.page,
      paged.totalPages,
    );

    if (!paged.items.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No matching styles';
      this.styleListEl.replaceChildren(empty);
      return;
    }

    const currentEffective = sel?.effectiveStyle ?? null;
    const currentHtml = buildCurrentStyleHtml(sel, currentEffective, doc, manifest);
    this.styleListObserver = makeStyleSwatchObserver(this.styleListEl, sel, currentHtml, doc, manifest);

    const rows = paged.items.map((entry) => {
      const compatSel = sel && isStyleCompatibleWithSelection(sel, entry.type) ? sel : null;
      const rowPreview = isStylePreviewMeaningful(entry.type, entry.status);
      return createStyleRow(entry, {
        sel: compatSel,
        isCurrent: currentEffective === entry.name,
        showPreview: rowPreview,
        currentHtmlCache: compatSel ? currentHtml : null,
        observer: rowPreview ? this.styleListObserver : null,
        title: entry.name,
        onClick: (e) => {
          if (e.shiftKey || !sel) {
            void this.bridge.copyText(entry.name, entry.name);
            return;
          }
          const edit = applyStyleToElement(source, sel, entry.name);
          this.bridge.applyEdit({
            from: edit.from,
            to: edit.to,
            insert: edit.insert,
            nextCursor: edit.nextCursor,
            label: `Applied "${entry.name}" to <${sel.tag}>`,
          });
          this.bridge.showToast(`Applied "${entry.name}" to <${sel.tag}>`);
        },
      });
    });

    this.styleListEl.replaceChildren(...rows);
    this.styleListEl.scrollTop = 0;
  }

  private wireEvents(): void {
    this.btnStyleTabDoc.addEventListener('click', () => {
      const st = activeStyleTypeForSelection(this.opts.getState().selectedElement);
      if (st) this.opts.onOpenDocs?.(st);
    });

    this.iconSearchEl.addEventListener('input', () => {
      this.iconPage = 1;
      this.renderIconGrid();
    });
    this.iconCatEl.addEventListener('change', () => {
      this.iconPage = 1;
      this.renderIconGrid();
    });
    this.iconPrevBtn.addEventListener('click', () => {
      if (this.iconPage > 1) {
        this.iconPage--;
        this.renderIconGrid();
      }
    });
    this.iconNextBtn.addEventListener('click', () => {
      this.iconPage++;
      this.renderIconGrid();
    });

    this.btnStyleMatch.addEventListener('click', () => {
      this.styleListMatchSelected = !this.styleListMatchSelected;
      if (this.styleListMatchSelected) this.styleTypeEl.value = '';
      this.styleListPage = 1;
      this.updateStyleSelectionBar();
      this.renderStyleList();
    });
    this.styleSearchEl.addEventListener('input', () => {
      this.styleListPage = 1;
      this.renderStyleList();
    });
    this.styleTypeEl.addEventListener('change', () => {
      if (this.styleTypeEl.value) this.styleListMatchSelected = false;
      this.styleListPage = 1;
      this.updateStyleSelectionBar();
      this.renderStyleList();
    });
    this.stylePrevBtn.addEventListener('click', () => {
      if (this.styleListPage > 1) {
        this.styleListPage--;
        this.renderStyleList();
      }
    });
    this.styleNextBtn.addEventListener('click', () => {
      this.styleListPage++;
      this.renderStyleList();
    });
  }
}
