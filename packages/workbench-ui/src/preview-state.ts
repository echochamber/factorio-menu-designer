// Captures and restores Live Preview interactive widget state across live Markup edits.
// Explicit Markup attribute changes override saved interactive state automatically.

interface SavedControlState {
  value: string;
  markupDefault: string;
}

interface SavedScrollState {
  top: number;
  left: number;
}

function controlKey(kind: string, el: HTMLElement, ordinal: number): string {
  const name = el.dataset.fuiName;
  return name ? `${kind}:name:${name}` : `${kind}:idx:${ordinal}`;
}

function readTabbedPaneActive(pane: HTMLElement): string {
  const btns = pane.querySelectorAll<HTMLButtonElement>(':scope > .fui-tabs > [data-fui-tab-btn]');
  for (const btn of btns) {
    if (btn.classList.contains('selected')) return btn.dataset.fuiTabBtn ?? '0';
  }
  return '0';
}

function applyTabbedPaneActive(pane: HTMLElement, idxStr: string) {
  const btns = [...pane.querySelectorAll<HTMLButtonElement>(':scope > .fui-tabs > [data-fui-tab-btn]')];
  if (!btns.length) return;
  const maxIdx = btns.length - 1;
  const parsed = Number(idxStr);
  const clamped = String(Number.isFinite(parsed) ? Math.max(0, Math.min(maxIdx, Math.round(parsed))) : 0);

  for (const btn of btns) {
    btn.classList.toggle('selected', btn.dataset.fuiTabBtn === clamped);
  }
  pane.querySelectorAll<HTMLElement>(':scope > .fui-tab-content > [data-fui-tab-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.fuiTabPanel !== clamped;
  });
}

function readDropdownSelected(dd: HTMLElement): string {
  const opts = dd.querySelectorAll<HTMLButtonElement>('[data-fui-dropdown-opt]');
  for (const opt of opts) {
    if (opt.classList.contains('selected')) return opt.dataset.fuiDropdownOpt ?? '0';
  }
  return '0';
}

function applyDropdownSelected(dd: HTMLElement, idxStr: string) {
  const opts = [...dd.querySelectorAll<HTMLButtonElement>('[data-fui-dropdown-opt]')];
  if (!opts.length) return;
  const parsed = Number(idxStr);
  const idx = Number.isFinite(parsed) ? Math.max(0, Math.min(opts.length - 1, Math.round(parsed))) : 0;
  const chosen = opts[idx]!;
  for (const opt of opts) {
    opt.classList.toggle('selected', opt === chosen);
  }
  const valEl = dd.querySelector<HTMLElement>('.fui-dropdown-value');
  if (valEl) valEl.textContent = chosen.textContent;
}

function readCheckState(el: HTMLElement): string {
  return el.classList.contains('selected') ? '1' : '0';
}

function applyCheckState(el: HTMLElement, state: string) {
  const on = state === '1';
  el.classList.toggle('selected', on);
  el.setAttribute('aria-checked', on ? 'true' : 'false');
}

function readSliderValue(slider: HTMLElement): string {
  const input = slider.querySelector<HTMLInputElement>('.fui-slider-input');
  return input ? input.value : '0';
}

function applySliderValue(slider: HTMLElement, valStr: string) {
  const input = slider.querySelector<HTMLInputElement>('.fui-slider-input');
  const min = Number(slider.dataset.min ?? input?.min ?? '0');
  const max = Number(slider.dataset.max ?? input?.max ?? '100');
  const raw = Number(valStr);
  if (!Number.isFinite(raw)) return;
  const val = Math.max(min, Math.min(max, raw));
  const norm = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0;
  slider.style.setProperty('--fui-value', String(norm));
  if (input) input.value = String(val);
  slider.title = String(val);
}

export class PreviewStateStore {
  private readonly controls = new Map<string, SavedControlState>();
  private readonly scrolls = new Map<string, SavedScrollState>();

  clear() {
    this.controls.clear();
    this.scrolls.clear();
  }

  private captureControl(key: string, el: HTMLElement, currentValue: string) {
    const markupDefault = el.dataset.fuiDefault ?? currentValue;
    if (currentValue !== markupDefault) {
      this.controls.set(key, { value: currentValue, markupDefault });
    } else {
      this.controls.delete(key);
    }
  }

  private restoreControl(
    key: string,
    el: HTMLElement,
    freshDefault: string,
    apply: (value: string) => void,
  ) {
    el.dataset.fuiDefault = freshDefault;
    const saved = this.controls.get(key);
    if (!saved) return;
    if (saved.markupDefault === freshDefault) {
      apply(saved.value);
    } else {
      // Markup explicitly changed this control's default; drop stale override.
      this.controls.delete(key);
    }
  }

  capture(stage: HTMLElement) {
    stage.querySelectorAll<HTMLElement>('[data-fui-tabbed-pane]').forEach((el, i) => {
      this.captureControl(controlKey('tab', el, i), el, readTabbedPaneActive(el));
    });
    stage.querySelectorAll<HTMLElement>('[data-fui-dropdown]').forEach((el, i) => {
      this.captureControl(controlKey('dd', el, i), el, readDropdownSelected(el));
    });
    stage.querySelectorAll<HTMLElement>('[data-fui-check="checkbox"]').forEach((el, i) => {
      this.captureControl(controlKey('chk', el, i), el, readCheckState(el));
    });
    stage.querySelectorAll<HTMLElement>('[data-fui-check="radiobutton"]').forEach((el, i) => {
      this.captureControl(controlKey('rad', el, i), el, readCheckState(el));
    });
    stage.querySelectorAll<HTMLElement>('[data-fui-slider]').forEach((el, i) => {
      this.captureControl(controlKey('sld', el, i), el, readSliderValue(el));
    });
    stage.querySelectorAll<HTMLInputElement>('.fui-textfield').forEach((el, i) => {
      this.captureControl(controlKey('txt', el, i), el, el.value);
    });
    stage.querySelectorAll<HTMLElement>('.scroll_pane').forEach((el, i) => {
      const key = controlKey('scr', el, i);
      if (el.scrollTop > 0 || el.scrollLeft > 0) {
        this.scrolls.set(key, { top: el.scrollTop, left: el.scrollLeft });
      } else {
        this.scrolls.delete(key);
      }
    });
  }

  restore(stage: HTMLElement) {
    stage.querySelectorAll<HTMLElement>('[data-fui-tabbed-pane]').forEach((el, i) => {
      const fresh = readTabbedPaneActive(el);
      this.restoreControl(controlKey('tab', el, i), el, fresh, (v) => applyTabbedPaneActive(el, v));
    });
    stage.querySelectorAll<HTMLElement>('[data-fui-dropdown]').forEach((el, i) => {
      const fresh = readDropdownSelected(el);
      this.restoreControl(controlKey('dd', el, i), el, fresh, (v) => applyDropdownSelected(el, v));
    });
    stage.querySelectorAll<HTMLElement>('[data-fui-check="checkbox"]').forEach((el, i) => {
      const fresh = readCheckState(el);
      this.restoreControl(controlKey('chk', el, i), el, fresh, (v) => applyCheckState(el, v));
    });
    stage.querySelectorAll<HTMLElement>('[data-fui-check="radiobutton"]').forEach((el, i) => {
      const fresh = readCheckState(el);
      this.restoreControl(controlKey('rad', el, i), el, fresh, (v) => applyCheckState(el, v));
    });
    stage.querySelectorAll<HTMLElement>('[data-fui-slider]').forEach((el, i) => {
      const fresh = readSliderValue(el);
      this.restoreControl(controlKey('sld', el, i), el, fresh, (v) => applySliderValue(el, v));
    });
    stage.querySelectorAll<HTMLInputElement>('.fui-textfield').forEach((el, i) => {
      const fresh = el.value;
      this.restoreControl(controlKey('txt', el, i), el, fresh, (v) => {
        el.value = v;
      });
    });
    stage.querySelectorAll<HTMLElement>('.scroll_pane').forEach((el, i) => {
      const saved = this.scrolls.get(controlKey('scr', el, i));
      if (saved) {
        el.scrollTop = saved.top;
        el.scrollLeft = saved.left;
      }
    });
  }
}
