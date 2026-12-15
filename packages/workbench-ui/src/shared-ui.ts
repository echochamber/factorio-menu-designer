// Internal DOM and style-swatch helpers shared by workbench-ui controllers.
import {
  STYLE_TYPE_FOR_ELEMENT,
  type BlueprintDocument,
  type CustomStyleDef,
} from '@echochamber/factorio-menu-designer';
import {
  fuzzyScoreAny,
  isStyleCompatibleWithSelection,
  isStylePreviewMeaningful,
  renderStyleSwatchHtml,
  type SelectedElement,
} from '@factorio-menu-designer/editor-core';
import type { AssetProvider, PackManifestLite } from './assets.js';

export interface StyleEntry {
  name: string;
  type: string;
  status: string;
}

export function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing required workbench element #${id}`);
  return node as T;
}

export function byIdOptional<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

export function createToastController(toastEl: HTMLElement, durationMs = 1700): (msg: string) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (msg: string) => {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => {
      toastEl.hidden = true;
    }, durationMs);
  };
}

export function activeStyleTypeForSelection(sel: SelectedElement | null): string | null {
  if (!sel) return null;
  if (sel.elementType === 'flow' && sel.direction) {
    return `${sel.direction}_flow_style`;
  }
  return STYLE_TYPE_FOR_ELEMENT[sel.elementType];
}

export function getAllStyles(manifest: PackManifestLite, customStyles: readonly CustomStyleDef[]): StyleEntry[] {
  const map = new Map<string, StyleEntry>();
  for (const [name, s] of Object.entries(manifest.styles ?? {})) {
    map.set(name, { name, type: s.type, status: s.status });
  }
  for (const cs of customStyles) {
    map.set(cs.name, { name: cs.name, type: cs.type, status: 'custom' });
  }
  return [...map.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

export function filterAndRankStyles(
  entries: readonly StyleEntry[],
  query: string,
  predicate: (entry: StyleEntry) => boolean,
): StyleEntry[] {
  const trimmed = query.trim();
  const matched: { entry: StyleEntry; score: number }[] = [];
  for (const entry of entries) {
    if (!predicate(entry)) continue;
    const score = trimmed ? fuzzyScoreAny(trimmed, [entry.name, entry.type]) : 0;
    if (score === null) continue;
    matched.push({ entry, score });
  }
  if (trimmed) {
    matched.sort((a, b) => b.score - a.score || (a.entry.name < b.entry.name ? -1 : 1));
  }
  return matched.map((m) => m.entry);
}

export function renderPager(
  pagerEl: HTMLElement,
  prevBtn: HTMLButtonElement,
  pageLabelEl: HTMLElement,
  nextBtn: HTMLButtonElement,
  page: number,
  totalPages: number,
): void {
  pagerEl.hidden = totalPages <= 1;
  pageLabelEl.textContent = `${page} / ${totalPages}`;
  prevBtn.disabled = page <= 1;
  nextBtn.disabled = page >= totalPages;
}

export function fitSwatchSlots(slots: Iterable<HTMLElement>): void {
  const list: Array<{ slot: HTMLElement; box: HTMLElement }> = [];
  for (const slot of slots) {
    const box = slot.parentElement;
    if (!box) continue;
    slot.style.transform = '';
    slot.style.margin = '';
    list.push({ slot, box });
  }
  if (!list.length) return;

  // Read all layout metrics in one pass before writing transforms to avoid N forced synchronous reflows.
  const measurements = list.map(({ slot, box }) => ({
    slot,
    naturalW: slot.scrollWidth || slot.offsetWidth,
    naturalH: slot.scrollHeight || slot.offsetHeight,
    availW: Math.max(40, box.clientWidth - 16),
  }));

  const maxH = 100;
  for (const { slot, naturalW, naturalH, availW } of measurements) {
    if (!naturalW || !naturalH) continue;
    const scale = Math.min(0.92, availW / naturalW, maxH / naturalH);
    if (scale < 0.999) {
      slot.style.transform = `scale(${scale.toFixed(3)})`;
      // Collapse the flex layout box to the scaled visual footprint so the swatch stays centered without clipping.
      const trimH = (naturalH * (1 - scale)) / 2;
      const trimW = (naturalW * (1 - scale)) / 2;
      slot.style.margin = `${-trimH.toFixed(1)}px ${-trimW.toFixed(1)}px`;
    }
  }
}

export function fitSwatchSlot(slot: HTMLElement): void {
  fitSwatchSlots([slot]);
}

export function createStyleRow(
  entry: StyleEntry,
  opts: {
    sel: SelectedElement | null;
    isCurrent: boolean;
    isHighlighted?: boolean;
    showPreview: boolean;
    scopedMode?: boolean;
    rowIndex?: number;
    isStarred?: boolean;
    onToggleStar?: () => void;
    currentHtmlCache: string | null;
    observer: IntersectionObserver | null;
    role?: string;
    title: string;
    onClick: (e: MouseEvent) => void;
    onHover?: () => void;
  },
): HTMLButtonElement {
  const row = document.createElement('button');
  row.type = 'button';
  if (opts.role) row.role = opts.role;
  row.className = 'style-row';
  if (opts.isHighlighted) row.classList.add('is-highlighted');
  if (opts.isCurrent) row.classList.add('is-current');
  row.dataset.styleName = entry.name;
  row.title = opts.title;

  const head = document.createElement('div');
  head.className = 'style-row-head';

  const main = document.createElement('span');
  main.className = 'style-row-main';
  if (opts.rowIndex !== undefined) {
    const idxEl = document.createElement('span');
    idxEl.className = 'style-row-idx';
    idxEl.textContent = String(opts.rowIndex);
    main.appendChild(idxEl);
  }
  const code = document.createElement('code');
  code.textContent = entry.name;
  main.appendChild(code);
  if (opts.isCurrent) {
    const badge = document.createElement('span');
    badge.className = 'style-tag-current';
    badge.textContent = 'current';
    main.appendChild(badge);
  }

  head.appendChild(main);
  if (opts.scopedMode) {
    if (entry.status !== 'full') {
      const meta = document.createElement('span');
      meta.className = 'style-meta';
      meta.textContent = entry.status;
      head.appendChild(meta);
    }
  } else {
    const meta = document.createElement('span');
    meta.className = 'style-meta';
    meta.textContent = entry.status === 'full' ? entry.type : `${entry.type} · ${entry.status}`;
    head.appendChild(meta);
  }
  if (opts.onToggleStar) {
    const starBtn = document.createElement('span');
    starBtn.role = 'button';
    starBtn.tabIndex = -1;
    starBtn.className = opts.isStarred ? 'style-row-star is-starred' : 'style-row-star';
    starBtn.textContent = opts.isStarred ? '★' : '☆';
    starBtn.title = opts.isStarred ? 'Remove from shortlist' : 'Star to shortlist';
    starBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      opts.onToggleStar?.();
    });
    head.appendChild(starBtn);
  }
  row.appendChild(head);

  if (opts.showPreview) {
    const compare = document.createElement('div');
    compare.className = opts.sel ? 'style-compare' : 'style-compare is-single';
    compare.dataset.stylePreviewName = entry.name;
    compare.dataset.stylePreviewType = entry.type;

    if (opts.sel) {
      const curCol = document.createElement('div');
      curCol.className = 'style-swatch-col';
      const curBox = document.createElement('div');
      curBox.className = 'style-swatch-box';
      const curInner = document.createElement('div');
      curInner.className = 'style-swatch-inner';
      curInner.dataset.swatchRole = 'current';
      if (opts.currentHtmlCache) curInner.dataset.ready = '0';
      curBox.appendChild(curInner);
      curCol.appendChild(curBox);

      const arrow = document.createElement('span');
      arrow.className = 'style-swatch-arrow';
      arrow.textContent = '→';

      const nextCol = document.createElement('div');
      nextCol.className = 'style-swatch-col';
      const nextBox = document.createElement('div');
      nextBox.className = 'style-swatch-box';
      const nextInner = document.createElement('div');
      nextInner.className = 'style-swatch-inner';
      nextInner.dataset.swatchRole = 'candidate';
      nextBox.appendChild(nextInner);
      nextCol.appendChild(nextBox);

      compare.append(curCol, arrow, nextCol);
    } else {
      const nextCol = document.createElement('div');
      nextCol.className = 'style-swatch-col';
      const nextBox = document.createElement('div');
      nextBox.className = 'style-swatch-box';
      const nextInner = document.createElement('div');
      nextInner.className = 'style-swatch-inner';
      nextInner.dataset.swatchRole = 'candidate';
      nextBox.appendChild(nextInner);
      nextCol.appendChild(nextBox);
      compare.appendChild(nextCol);
    }

    row.appendChild(compare);
    opts.observer?.observe(compare);
  }

  if (opts.onHover) row.addEventListener('mouseenter', opts.onHover);
  row.addEventListener('click', opts.onClick);
  return row;
}

export function makeStyleSwatchObserver(
  rootEl: HTMLElement,
  sel: SelectedElement | null,
  currentHtml: string | null,
  latestDoc: BlueprintDocument,
  manifest: PackManifestLite,
): IntersectionObserver {
  return new IntersectionObserver(
    (entries, obs) => {
      const slotsToFit: HTMLElement[] = [];
      for (const item of entries) {
        if (!item.isIntersecting) continue;
        const container = item.target as HTMLElement;
        obs.unobserve(container);
        const sName = container.dataset.stylePreviewName;
        const sType = container.dataset.stylePreviewType;
        if (!sName || !sType) continue;
        const effectiveSel = sel && isStyleCompatibleWithSelection(sel, sType) ? sel : null;
        const curSlot = container.querySelector<HTMLElement>('[data-swatch-role="current"]');
        if (curSlot && currentHtml && effectiveSel) {
          curSlot.innerHTML = currentHtml;
          slotsToFit.push(curSlot);
        }
        const candSlot = container.querySelector<HTMLElement>('[data-swatch-role="candidate"]');
        if (candSlot) {
          candSlot.innerHTML = renderStyleSwatchHtml(effectiveSel, latestDoc, sName, sType, manifest);
          slotsToFit.push(candSlot);
        }
      }
      if (slotsToFit.length) {
        fitSwatchSlots(slotsToFit);
      }
    },
    { root: rootEl, rootMargin: '120px' },
  );
}

export function buildCurrentStyleHtml(
  sel: SelectedElement | null,
  currentEffective: string | null,
  latestDoc: BlueprintDocument,
  manifest: PackManifestLite,
): string | null {
  const selStyleType = activeStyleTypeForSelection(sel);
  if (sel && currentEffective && selStyleType && isStylePreviewMeaningful(selStyleType)) {
    return renderStyleSwatchHtml(sel, latestDoc, currentEffective, selStyleType, manifest);
  }
  return null;
}

export function appendSpriteThumbNode(
  parent: HTMLElement,
  spritePath: string,
  manifest: PackManifestLite,
  provider: AssetProvider,
  isCurrentProvider: () => boolean,
  fallbackText?: string,
  className?: string,
): void {
  const info = manifest.icons[spritePath];
  if (info?.file && provider.mode !== 'wireframe') {
    const img = document.createElement('img');
    if (className) img.className = className;
    img.alt = '';
    void provider.getIconUrl(spritePath).then((url) => {
      if (url && isCurrentProvider()) img.src = url;
    });
    parent.appendChild(img);
    return;
  }
  if (info) {
    const icon = document.createElement('span');
    icon.className = `fui-icon ${info.class}`;
    parent.appendChild(icon);
    return;
  }
  if (fallbackText !== undefined) {
    parent.textContent = fallbackText;
  }
}
