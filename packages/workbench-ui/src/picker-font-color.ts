// Font and Color popover pickers extracted from PickerSuiteController.
import {
  FACTORIO_FONTS,
  FACTORIO_UI_COLORS,
  applyStyleDefProp,
  type AnchorRectLike,
  type StyleDefAtCursor,
  type WorkbenchHostBridge,
} from '@factorio-menu-designer/editor-core';
import { byId } from './shared-ui.js';

export interface FontColorPickerDeps {
  bridge: WorkbenchHostBridge;
  getStyleDefState: () => { source: string; selectedStyleDef: StyleDefAtCursor | null };
  closeOthers: (except: 'font' | 'color') => void;
  resolveAnchor: (anchorRect?: AnchorRectLike | null) => AnchorRectLike | null;
  positionPopover: (popEl: HTMLElement, anchor: AnchorRectLike | null, width: number, height: number) => void;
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

export class FontColorPickers {
  private readonly fontMenuPopover = byId<HTMLDivElement>('font-menu-popover');
  private readonly fontMenuSearch = byId<HTMLInputElement>('font-menu-search');
  private readonly fontMenuList = byId<HTMLDivElement>('font-menu-list');
  private readonly colorMenuPopover = byId<HTMLDivElement>('color-menu-popover');
  private readonly colorPaletteGrid = byId<HTMLDivElement>('color-palette-grid');
  private readonly colorCustomInput = byId<HTMLInputElement>('color-custom-input');
  private readonly colorCustomRgb = byId<HTMLElement>('color-custom-rgb');
  private readonly btnColorApply = byId<HTMLButtonElement>('btn-color-apply');

  fontOpen = false;
  colorOpen = false;

  constructor(private readonly deps: FontColorPickerDeps) {
    this.fontMenuPopover.addEventListener('click', (e) => e.stopPropagation());
    this.fontMenuSearch.addEventListener('input', () => this.renderFontMenu());
    this.fontMenuSearch.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        this.setFontOpen(false, undefined, true);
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
  }

  getFontSearchInput(): HTMLInputElement {
    return this.fontMenuSearch;
  }

  handleOutsideClick(target: HTMLElement): void {
    if (this.fontOpen && !this.fontMenuPopover.contains(target)) this.setFontOpen(false);
    if (this.colorOpen && !this.colorMenuPopover.contains(target)) this.setColorOpen(false);
  }

  private renderFontMenu(): void {
    const query = this.fontMenuSearch.value.trim().toLowerCase();
    const currentFont = this.deps.getStyleDefState().selectedStyleDef?.fontValue ?? null;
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
        const { source, selectedStyleDef } = this.deps.getStyleDefState();
        if (!selectedStyleDef) return;
        const edit = applyStyleDefProp(
          source,
          selectedStyleDef,
          'font',
          selectedStyleDef.fontValueStart,
          selectedStyleDef.fontValueEnd,
          f.name,
        );
        this.deps.bridge.applyEdit({
          from: edit.from,
          to: edit.to,
          insert: edit.insert,
          nextCursor: edit.nextCursor,
          label: `Set font="${f.name}"`,
        });
        this.setFontOpen(false, undefined, true);
        this.deps.bridge.showToast(`Set font="${f.name}"`);
      });
      return btn;
    });
    this.fontMenuList.replaceChildren(...rows);
  }

  setFontOpen(open: boolean, anchorRect?: AnchorRectLike | null, returnFocus = false): void {
    this.fontOpen = open;
    if (open) {
      this.deps.closeOthers('font');
      this.fontMenuSearch.value = '';
      this.renderFontMenu();
      this.fontMenuPopover.hidden = false;
      this.deps.positionPopover(this.fontMenuPopover, this.deps.resolveAnchor(anchorRect), 340, 380);
      requestAnimationFrame(() => {
        if (this.fontOpen) this.fontMenuPopover.classList.add('is-open');
      });
      this.fontMenuSearch.focus({ preventScroll: true });
    } else {
      this.fontMenuPopover.classList.remove('is-open');
      this.fontMenuPopover.hidden = true;
      if (returnFocus) this.deps.onRequestEditorFocus?.();
    }
    this.deps.onVisibilityChange?.();
  }

  private applyColorRgb(rgb: string): void {
    const { source, selectedStyleDef } = this.deps.getStyleDefState();
    if (!selectedStyleDef) return;
    const edit = applyStyleDefProp(
      source,
      selectedStyleDef,
      selectedStyleDef.colorAttrName,
      selectedStyleDef.colorValueStart,
      selectedStyleDef.colorValueEnd,
      rgb,
    );
    this.deps.bridge.applyEdit({
      from: edit.from,
      to: edit.to,
      insert: edit.insert,
      nextCursor: edit.nextCursor,
      label: `Set ${selectedStyleDef.colorAttrName}="${rgb}"`,
    });
    this.setColorOpen(false, undefined, true);
    this.deps.bridge.showToast(`Set ${selectedStyleDef.colorAttrName}="${rgb}"`);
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

  setColorOpen(open: boolean, anchorRect?: AnchorRectLike | null, returnFocus = false): void {
    this.colorOpen = open;
    if (open) {
      this.deps.closeOthers('color');
      this.renderColorMenu();
      this.colorMenuPopover.hidden = false;
      this.deps.positionPopover(this.colorMenuPopover, this.deps.resolveAnchor(anchorRect), 340, 260);
      requestAnimationFrame(() => {
        if (this.colorOpen) this.colorMenuPopover.classList.add('is-open');
      });
    } else {
      this.colorMenuPopover.classList.remove('is-open');
      this.colorMenuPopover.hidden = true;
      if (returnFocus) this.deps.onRequestEditorFocus?.();
    }
    this.deps.onVisibilityChange?.();
  }
}
