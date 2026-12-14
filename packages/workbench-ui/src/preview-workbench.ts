// Portable Live Preview, interactive Factorio 2.0 widget state, Lua sandbox, diagnostics, and control.lua / data.lua + Diff controller.
import {
  collectSprites,
  emitControlLua,
  emitDataLua,
  iconClass,
  parseBlueprintAuto,
  renderPreviewHtml,
  validateBlueprint,
  type BlueprintDocument,
  type BlueprintFormat,
  type Diagnostic,
} from '@echochamber/factorio-menu-designer';
import {
  MemoryStorageAdapter,
  cloneDocWithNodePatch,
  highlightLuaToHtml,
  nextScale,
  renderDiffHtml,
  type SelectedElement,
  type WorkbenchHostBridge,
  type WorkbenchStorageAdapter,
} from '@factorio-menu-designer/editor-core';
import {
  type AssetProvider,
  type PackManifestLite,
  SAFE_ICON_URL_RE,
  WireframeFallbackProvider,
} from './assets.js';
import {
  FactorioLuaSandbox,
  type GuiEventName,
  type SandboxLogEntry,
} from './lua-sandbox.js';
import { PreviewStateStore } from './preview-state.js';
import { byId, byIdOptional } from './shared-ui.js';

export type ConsoleMode = 'normal' | 'collapsed' | 'expanded';
export type RightTab = 'preview' | 'control' | 'data';

export interface SavedCheckpoint {
  source: string;
  format: BlueprintFormat;
  savedAt?: number;
  label?: string;
}

export interface DiffBaselineOptions {
  emptyMessage?: string;
}

export interface PreviewWorkbenchOptions {
  bridge: WorkbenchHostBridge;
  storage?: WorkbenchStorageAdapter;
  consoleModeStorageKey?: string;
  defaultConsoleMode?: ConsoleMode;
  onProviderApplied?: (manifest: PackManifestLite, provider: AssetProvider) => void;
}

export class PreviewWorkbenchController {
  private readonly bridge: WorkbenchHostBridge;
  private readonly storage: WorkbenchStorageAdapter;
  private readonly consoleModeKey: string;
  private readonly onProviderApplied?: (manifest: PackManifestLite, provider: AssetProvider) => void;

  private readonly kitCssEl = byId<HTMLStyleElement>('kit-css');
  private readonly customCssEl = byId<HTMLStyleElement>('custom-css');
  private readonly previewIconCssEl = byId<HTMLStyleElement>('preview-icon-css');
  private readonly rightPreviewPanel = byId<HTMLDivElement>('right-preview');
  private readonly rightLuaPanel = byId<HTMLDivElement>('right-lua');
  private readonly previewStage = byId<HTMLDivElement>('preview-stage');
  private readonly btnPreviewInspect = byId<HTMLButtonElement>('btn-preview-inspect');
  private readonly btnLuaLive = byId<HTMLButtonElement>('btn-lua-live');
  private readonly btnScale = byId<HTMLButtonElement>('btn-scale');
  private readonly diagSummaryEl = byId<HTMLSpanElement>('diag-summary');
  private readonly diagListEl = byId<HTMLDivElement>('diag-list');

  private readonly luaFnInput = byId<HTMLInputElement>('lua-fn-name');
  private readonly luaEmitSwitch = byId<HTMLDivElement>('lua-emit-switch');
  private readonly luaGenGroup = byIdOptional<HTMLElement>('lua-gen-group');
  private readonly luaGenSep = byIdOptional<HTMLElement>('lua-gen-sep');
  private readonly luaViewSwitch = byId<HTMLDivElement>('lua-view-switch');
  private readonly luaDiffSummary = byId<HTMLSpanElement>('lua-diff-summary');
  private readonly btnCopyLua = byId<HTMLButtonElement>('btn-copy-lua');
  private readonly luaOutputEl = byId<HTMLPreElement>('lua-output');

  // Optional left-pane Test Lua console controls (present when Lua sandbox panel is mounted).
  private readonly btnLuaRun = byIdOptional<HTMLButtonElement>('btn-lua-run');
  private readonly btnLuaStop = byIdOptional<HTMLButtonElement>('btn-lua-stop');
  private readonly luaStatusEl = byIdOptional<HTMLSpanElement>('lua-status');
  private readonly luaConsoleWrap = byIdOptional<HTMLDivElement>('lua-console-wrap');
  private readonly btnLuaConsoleToggle = byIdOptional<HTMLButtonElement>('btn-lua-console-toggle');
  private readonly luaConsoleChevron = byIdOptional<HTMLSpanElement>('lua-console-chevron');
  private readonly luaConsoleBadge = byIdOptional<HTMLSpanElement>('lua-console-badge');
  private readonly btnLuaConsoleExpand = byIdOptional<HTMLButtonElement>('btn-lua-console-expand');
  private readonly btnLuaClearLog = byIdOptional<HTMLButtonElement>('btn-lua-clear-log');
  private readonly luaConsoleEl = byIdOptional<HTMLDivElement>('lua-console');

  private provider: AssetProvider = new WireframeFallbackProvider();
  private manifest: PackManifestLite = { icons: {} };
  private latestDoc: BlueprintDocument = { styles: [], roots: [], diagnostics: [] };
  private latestControlLua = '';
  private latestDataLua = '';
  private controlLuaDirty = true;
  private dataLuaDirty = true;
  private checkpoint: SavedCheckpoint | null = null;
  private cachedCheckpointDoc: { source: string; format: BlueprintFormat; doc: BlueprintDocument } | null = null;
  private cachedCheckpointLua: {
    doc: BlueprintDocument;
    tab: 'control' | 'data';
    fnName: string;
    format: 'vanilla' | 'flib';
    code: string;
  } | null = null;
  private diffEmptyMessage: string | null = null;
  private testLuaSource = '';

  private readonly luaSandbox = new FactorioLuaSandbox();
  private readonly previewState = new PreviewStateStore();
  private luaLive = false;
  private luaUserStopped = false;
  private luaLoadSeq = 0;
  private luaEditTimer: ReturnType<typeof setTimeout> | undefined;
  private consoleMode: ConsoleMode = 'normal';
  private consoleLastOpenMode: 'normal' | 'expanded' = 'normal';

  private rightTab: RightTab = 'preview';
  private luaEmitFormat: 'vanilla' | 'flib' = 'vanilla';
  private luaViewMode: 'code' | 'diff' = 'code';
  private previewInspectMode = false;
  private lastHoveredEl: HTMLElement | null = null;
  private currentScale = 1;
  private windowDragOffset = { x: 0, y: 0 };
  private previewRenderSeq = 0;
  private lastCustomCss = '';
  private lastIconCss = '';
  private transientPreviewActive = false;
  private transientDomRestore: (() => void) | null = null;
  private readonly listenerAbort = new AbortController();

  constructor(opts: PreviewWorkbenchOptions) {
    this.bridge = opts.bridge;
    this.storage = opts.storage ?? new MemoryStorageAdapter();
    this.consoleModeKey = opts.consoleModeStorageKey ?? 'fui:console-mode:v1';
    this.onProviderApplied = opts.onProviderApplied;

    const savedConsoleMode = this.storage.getItem(this.consoleModeKey);
    const initialConsoleMode: ConsoleMode =
      savedConsoleMode === 'collapsed' || savedConsoleMode === 'expanded' || savedConsoleMode === 'normal'
        ? savedConsoleMode
        : (opts.defaultConsoleMode ?? 'normal');
    this.applyConsoleMode(initialConsoleMode);
    this.setLuaStatus('off', 'Off');
    this.renderLuaConsole([]);
    this.applyScale(1);
    this.wireEvents();
  }

  getProvider(): AssetProvider {
    return this.provider;
  }

  getManifest(): PackManifestLite {
    return this.manifest;
  }

  getDocument(): BlueprintDocument {
    return this.latestDoc;
  }

  getControlLua(): string {
    if (this.controlLuaDirty) {
      this.latestControlLua = emitControlLua(this.latestDoc, {
        fnName: this.getLuaFnName(),
        format: this.luaEmitFormat,
      });
      this.controlLuaDirty = false;
    }
    return this.latestControlLua;
  }

  getDataLua(): string {
    if (this.dataLuaDirty) {
      this.latestDataLua = emitDataLua(this.latestDoc);
      this.dataLuaDirty = false;
    }
    return this.latestDataLua;
  }

  isLuaLive(): boolean {
    return this.luaLive;
  }

  getRightTab(): RightTab {
    return this.rightTab;
  }

  getLuaEmitFormat(): 'vanilla' | 'flib' {
    return this.luaEmitFormat;
  }

  getLuaFnName(): string {
    return this.luaFnInput.value.trim() || 'build';
  }

  setLuaEmitFormat(format: 'vanilla' | 'flib'): void {
    if (format === this.luaEmitFormat) return;
    this.luaEmitFormat = format;
    this.luaEmitSwitch.querySelectorAll<HTMLButtonElement>('[data-lua-emit]').forEach((b) => {
      b.classList.toggle('active', b.dataset.luaEmit === format);
    });
    this.controlLuaDirty = true;
    this.updateLuaOutput();
  }

  resetWindowDrag(): void {
    this.windowDragOffset = { x: 0, y: 0 };
  }

  clearPreviewState(): void {
    this.previewState.clear();
  }

  setTestLuaSource(code: string, scheduleResync = false): void {
    if (code === this.testLuaSource) return;
    this.testLuaSource = code;
    if (!scheduleResync || !this.luaLive) return;
    clearTimeout(this.luaEditTimer);
    this.luaEditTimer = setTimeout(() => {
      void this.syncLuaSandbox();
    }, 350);
  }

  setCheckpoint(cp: SavedCheckpoint | null, opts?: DiffBaselineOptions): void {
    const nextEmpty = opts && 'emptyMessage' in opts ? (opts.emptyMessage ?? null) : this.diffEmptyMessage;
    const sameCp =
      this.checkpoint === cp ||
      (this.checkpoint !== null &&
        cp !== null &&
        this.checkpoint.source === cp.source &&
        this.checkpoint.format === cp.format &&
        this.checkpoint.label === cp.label);
    if (sameCp && nextEmpty === this.diffEmptyMessage) return;
    this.checkpoint = cp;
    this.diffEmptyMessage = nextEmpty;
    this.cachedCheckpointDoc = null;
    this.cachedCheckpointLua = null;
    this.updateLuaOutput();
  }

  setRightTab(tab: RightTab): void {
    this.rightTab = tab;
    document.querySelectorAll<HTMLButtonElement>('[data-right-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.rightTab === tab);
    });
    this.rightPreviewPanel.hidden = tab !== 'preview';
    this.rightLuaPanel.hidden = tab === 'preview';
    this.updateLuaOutput();
  }

  async applyProvider(next: AssetProvider): Promise<PackManifestLite> {
    const prev = this.provider;
    try {
      const cssHref = next.getKitCssHref?.() ?? null;
      const [css, nextManifest] = await Promise.all([
        cssHref ? Promise.resolve('') : next.loadKitCss(),
        next.loadManifest(),
      ]);
      this.provider = next;
      this.manifest = nextManifest;
      const existingLink = document.getElementById('kit-css-link') as HTMLLinkElement | null;
      if (cssHref) {
        this.kitCssEl.textContent = '';
        if (existingLink) {
          if (existingLink.href !== cssHref) existingLink.href = cssHref;
        } else {
          const link = document.createElement('link');
          link.id = 'kit-css-link';
          link.rel = 'stylesheet';
          link.href = cssHref;
          this.kitCssEl.insertAdjacentElement('afterend', link);
        }
      } else {
        existingLink?.remove();
        this.kitCssEl.textContent = css;
      }
      prev.dispose();
      this.onProviderApplied?.(nextManifest, next);
      this.setDocument(this.latestDoc);
      return nextManifest;
    } catch (err) {
      next.dispose();
      throw err;
    }
  }

  setDocument(
    doc: BlueprintDocument,
    opts?: { resetDrag?: boolean; clearState?: boolean },
  ): void {
    if (opts?.resetDrag) this.windowDragOffset = { x: 0, y: 0 };
    if (opts?.clearState) this.previewState.clear();

    this.latestDoc = doc;
    this.controlLuaDirty = true;
    this.dataLuaDirty = true;
    const diags = [...doc.diagnostics, ...validateBlueprint(doc, this.manifest)];
    this.renderDiagnostics(diags);

    if (this.rightTab !== 'preview') {
      this.updateLuaOutput();
    }

    if (this.luaLive) {
      void this.syncLuaSandbox();
    } else {
      this.renderPreviewFromDoc(doc, false);
    }
  }

  async startLuaSandbox(immediate = true): Promise<void> {
    this.luaLive = true;
    this.luaUserStopped = false;
    if (immediate) {
      await this.syncLuaSandbox();
    }
  }

  stopLuaSandbox(userInitiated = true): void {
    this.luaLive = false;
    if (userInitiated) this.luaUserStopped = true;
    this.luaLoadSeq++;
    clearTimeout(this.luaEditTimer);
    this.luaSandbox.dispose();
    this.setLuaStatus('off', 'Off');
    this.renderLuaConsole([]);
    this.renderPreviewFromDoc(this.latestDoc, false);
  }

  dispose(): void {
    this.listenerAbort.abort();
    clearTimeout(this.luaEditTimer);
    this.luaSandbox.dispose();
    this.provider.dispose();
  }

  ensureLuaLiveOnTabSwitch(): void {
    if (!this.luaLive && !this.luaUserStopped) {
      void this.startLuaSandbox();
    }
  }

  previewTransientPatch(
    sel: SelectedElement | null,
    patch: { style?: string; sprite?: string },
  ): void {
    if (!sel) return;
    // Patch style swaps directly on the live DOM element to avoid cloning/rebuilding the preview on every hover.
    if (patch.style && !patch.sprite && sel.line > 0) {
      const liveEl = this.previewStage.querySelector<HTMLElement>(`[data-fui-line="${sel.line}"]`);
      if (liveEl) {
        this.transientDomRestore?.();
        const prevClass = liveEl.className;
        const oldStyle = sel.effectiveStyle;
        if (oldStyle && liveEl.classList.contains(oldStyle)) {
          liveEl.classList.remove(oldStyle);
        }
        liveEl.classList.add(patch.style);
        this.transientDomRestore = () => {
          liveEl.className = prevClass;
        };
        this.transientPreviewActive = true;
        return;
      }
    }
    const patched = cloneDocWithNodePatch(this.latestDoc, sel, patch);
    if (!patched) return;
    this.transientPreviewActive = true;
    this.renderPreviewFromDoc(patched, false);
  }

  clearTransientPreview(commitPending = false): void {
    if (commitPending) {
      this.transientDomRestore = null;
      this.transientPreviewActive = false;
      return;
    }
    if (this.transientDomRestore) {
      this.transientDomRestore();
      this.transientDomRestore = null;
      this.transientPreviewActive = false;
      return;
    }
    if (!this.transientPreviewActive) return;
    this.transientPreviewActive = false;
    if (this.luaLive) {
      void this.syncLuaSandbox();
    } else {
      this.renderPreviewFromDoc(this.latestDoc, false);
    }
  }

  updateLuaOutput(): void {
    if (this.rightTab === 'preview') return;
    const isControl = this.rightTab === 'control';
    this.luaEmitSwitch.hidden = !isControl;
    if (this.luaGenGroup) {
      this.luaGenGroup.hidden = !isControl;
    } else {
      const fnLabel = this.luaFnInput.closest<HTMLElement>('.fn-label');
      if (fnLabel) fnLabel.hidden = !isControl;
    }
    if (this.luaGenSep) this.luaGenSep.hidden = !isControl;
    const after = isControl ? this.getControlLua() : this.getDataLua();

    if (this.luaViewMode === 'code') {
      this.luaOutputEl.classList.remove('is-diff');
      this.luaDiffSummary.hidden = true;
      this.luaOutputEl.innerHTML = highlightLuaToHtml(after);
      return;
    }

    this.luaOutputEl.classList.add('is-diff');
    if (!this.checkpoint) {
      this.luaDiffSummary.hidden = true;
      const note = document.createElement('div');
      note.className = 'diff-empty-note';
      if (this.diffEmptyMessage) {
        note.textContent = this.diffEmptyMessage;
      } else {
        note.innerHTML =
          'No checkpoint saved for this file yet. Click <strong>Checkpoint</strong> to capture a baseline.';
      }
      this.luaOutputEl.replaceChildren(note);
      return;
    }

    if (
      !this.cachedCheckpointDoc ||
      this.cachedCheckpointDoc.source !== this.checkpoint.source ||
      this.cachedCheckpointDoc.format !== this.checkpoint.format
    ) {
      this.cachedCheckpointDoc = {
        source: this.checkpoint.source,
        format: this.checkpoint.format,
        doc: parseBlueprintAuto(this.checkpoint.source, this.checkpoint.format),
      };
      this.cachedCheckpointLua = null;
    }
    const cpDoc = this.cachedCheckpointDoc.doc;
    const fnName = this.getLuaFnName();
    const tabKind: 'control' | 'data' = isControl ? 'control' : 'data';
    if (
      !this.cachedCheckpointLua ||
      this.cachedCheckpointLua.doc !== cpDoc ||
      this.cachedCheckpointLua.tab !== tabKind ||
      this.cachedCheckpointLua.fnName !== fnName ||
      this.cachedCheckpointLua.format !== this.luaEmitFormat
    ) {
      this.cachedCheckpointLua = {
        doc: cpDoc,
        tab: tabKind,
        fnName,
        format: this.luaEmitFormat,
        code: isControl
          ? emitControlLua(cpDoc, { fnName, format: this.luaEmitFormat })
          : emitDataLua(cpDoc),
      };
    }
    const before = this.cachedCheckpointLua.code;
    const { html, added, removed } = renderDiffHtml(before, after);
    this.luaOutputEl.innerHTML = html;
    this.luaDiffSummary.hidden = false;
    const summaryNodes: Array<Node | string> = [];
    if (this.checkpoint.label) {
      const refSpan = document.createElement('span');
      refSpan.className = 'diff-stat-ref';
      refSpan.textContent = this.checkpoint.label;
      summaryNodes.push(refSpan);
    }
    if (added === 0 && removed === 0) {
      summaryNodes.push('No changes');
    } else {
      const addSpan = document.createElement('span');
      addSpan.className = 'diff-stat-add';
      addSpan.textContent = `+${added}`;
      const delSpan = document.createElement('span');
      delSpan.className = 'diff-stat-del';
      delSpan.textContent = `-${removed}`;
      summaryNodes.push(addSpan, delSpan);
    }
    this.luaDiffSummary.replaceChildren(...summaryNodes);
  }

  private applyScale(scale: number): void {
    this.currentScale = scale;
    this.btnScale.textContent = `${scale}x`;
    this.previewStage.style.transform = scale === 1 ? '' : `scale(${scale})`;
  }

  private applyWindowDragOffset(): void {
    if (this.windowDragOffset.x === 0 && this.windowDragOffset.y === 0) return;
    const win = this.previewStage.querySelector<HTMLElement>('.fui-preview-root > [data-fui-frame]');
    if (win) win.style.translate = `${this.windowDragOffset.x}px ${this.windowDragOffset.y}px`;
  }

  private applyConsoleMode(mode: ConsoleMode): void {
    this.consoleMode = mode;
    if (mode !== 'collapsed') this.consoleLastOpenMode = mode;
    this.storage.setItem(this.consoleModeKey, mode);
    const collapsed = mode === 'collapsed';
    const expanded = mode === 'expanded';
    this.luaConsoleWrap?.classList.toggle('is-collapsed', collapsed);
    this.luaConsoleWrap?.classList.toggle('is-expanded', expanded);
    if (this.luaConsoleEl) this.luaConsoleEl.hidden = collapsed;
    if (this.luaConsoleChevron) this.luaConsoleChevron.textContent = collapsed ? '▸' : '▾';
    this.btnLuaConsoleToggle?.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    if (this.btnLuaConsoleExpand) {
      this.btnLuaConsoleExpand.hidden = collapsed;
      this.btnLuaConsoleExpand.textContent = expanded ? 'Compact' : 'Expand';
    }
    if (this.btnLuaClearLog) {
      this.btnLuaClearLog.hidden = collapsed;
    }
  }

  private renderLuaConsole(logs: SandboxLogEntry[]): void {
    if (this.luaConsoleBadge) {
      const errCount = logs.filter((l) => l.level === 'error').length;
      if (errCount > 0) {
        this.luaConsoleBadge.hidden = false;
        this.luaConsoleBadge.className = 'status-text status-err';
        this.luaConsoleBadge.textContent = `${errCount} error${errCount === 1 ? '' : 's'}`;
      } else if (logs.length > 0) {
        this.luaConsoleBadge.hidden = false;
        this.luaConsoleBadge.className = 'status-text';
        this.luaConsoleBadge.textContent = String(logs.length);
      } else {
        this.luaConsoleBadge.hidden = true;
      }
    }

    if (!this.luaConsoleEl) return;
    if (!logs.length) {
      const empty = document.createElement('div');
      empty.className = 'lua-log-row lua-log-event';
      empty.textContent = this.luaLive ? 'Listening for GUI events' : 'Stopped';
      this.luaConsoleEl.replaceChildren(empty);
      return;
    }

    const rows = logs.map((entry) => {
      const div = document.createElement('div');
      div.className = `lua-log-row lua-log-${entry.level}`;
      const prefix =
        entry.level === 'error'
          ? '[ERR] '
          : entry.level === 'event'
            ? '[EVT] '
            : entry.level === 'print'
              ? '> '
              : '[LOG] ';
      div.textContent = `${prefix}${entry.message}`;
      return div;
    });
    this.luaConsoleEl.replaceChildren(...rows);
    this.luaConsoleEl.scrollTop = this.luaConsoleEl.scrollHeight;
  }

  private setLuaStatus(state: 'off' | 'loading' | 'live' | 'error', label: string): void {
    const active = state === 'live' || state === 'loading';
    this.btnLuaLive.classList.toggle('btn-active', active);
    if (this.btnLuaStop) this.btnLuaStop.disabled = state === 'off';
    if (this.btnLuaRun) this.btnLuaRun.textContent = active ? 'Restart' : 'Run';

    if (state === 'live') {
      this.btnLuaLive.textContent = 'Lua: Live';
    } else if (state === 'error') {
      this.btnLuaLive.textContent = 'Lua: Error';
    } else if (state === 'loading') {
      this.btnLuaLive.textContent = 'Lua: ...';
    } else {
      this.btnLuaLive.textContent = 'Lua: Off';
    }

    if (this.luaStatusEl) {
      this.luaStatusEl.className = 'status-text lua-status-right';
      if (state === 'live') this.luaStatusEl.classList.add('status-ok');
      else if (state === 'error') this.luaStatusEl.classList.add('status-err');
      this.luaStatusEl.textContent = label;
    }
  }

  private renderDiagnostics(diags: Diagnostic[]): void {
    const errors = diags.filter((d) => d.severity === 'error').length;
    const warnings = diags.length - errors;
    if (errors > 0) {
      this.diagSummaryEl.hidden = false;
      this.diagSummaryEl.className = 'status-text status-err';
      this.diagSummaryEl.textContent = `${errors} error${errors === 1 ? '' : 's'}${warnings ? `, ${warnings} warn` : ''}`;
    } else if (warnings > 0) {
      this.diagSummaryEl.hidden = false;
      this.diagSummaryEl.className = 'status-text status-warn';
      this.diagSummaryEl.textContent = `${warnings} warning${warnings === 1 ? '' : 's'}`;
    } else {
      this.diagSummaryEl.hidden = true;
    }

    if (!diags.length) {
      this.diagListEl.hidden = true;
      this.diagListEl.replaceChildren();
      return;
    }

    this.diagListEl.hidden = false;
    const rows = diags.map((d) => {
      const row = document.createElement('div');
      row.className = `diag-item diag-${d.severity}`;
      const lineSpan = document.createElement('span');
      lineSpan.className = 'diag-line';
      lineSpan.textContent = `L${d.line}`;
      const msgSpan = document.createElement('span');
      msgSpan.textContent = d.message;
      row.append(lineSpan, msgSpan);
      if (d.line > 0) {
        row.style.cursor = 'pointer';
        row.addEventListener('click', () => this.bridge.revealLine(d.line));
      }
      return row;
    });
    this.diagListEl.replaceChildren(...rows);
  }

  private async syncPreviewIcons(sprites: string[], seq: number): Promise<void> {
    const active = this.provider;
    const rules: string[] = [];
    await Promise.all(
      sprites.map(async (sprite) => {
        const url = await active.getIconUrl(sprite);
        if (!url || seq !== this.previewRenderSeq || !SAFE_ICON_URL_RE.test(url)) return;
        rules.push(`.fui-preview-root .${iconClass(sprite)}{background-image:url("${url}");background-size:contain;background-position:center}`);
      }),
    );
    if (seq === this.previewRenderSeq) {
      const nextCss = rules.join('\n');
      if (nextCss !== this.lastIconCss) {
        this.lastIconCss = nextCss;
        this.previewIconCssEl.textContent = nextCss;
      }
    }
  }

  private renderPreviewFromDoc(doc: BlueprintDocument, emitPaths: boolean, preserveState = true): void {
    const seq = ++this.previewRenderSeq;
    this.lastHoveredEl = null;
    if (preserveState) {
      this.previewState.capture(this.previewStage);
    }
    const activeEl =
      document.activeElement instanceof HTMLElement && this.previewStage.contains(document.activeElement)
        ? document.activeElement
        : null;
    const activePath = activeEl?.dataset.fuiPath ?? null;
    const selStart = activeEl instanceof HTMLInputElement ? activeEl.selectionStart : null;
    const selEnd = activeEl instanceof HTMLInputElement ? activeEl.selectionEnd : null;

    const { html, customCss } = renderPreviewHtml(doc, this.manifest, { emitPaths });
    if (customCss !== this.lastCustomCss) {
      this.lastCustomCss = customCss;
      this.customCssEl.textContent = customCss;
    }
    this.previewStage.innerHTML = html;
    if (preserveState) {
      this.previewState.restore(this.previewStage);
    }
    this.applyWindowDragOffset();

    if (activePath) {
      const restored = this.previewStage.querySelector<HTMLElement>(`[data-fui-path="${CSS.escape(activePath)}"]`);
      if (restored) {
        restored.focus({ preventScroll: true });
        if (restored instanceof HTMLInputElement && selStart !== null && selEnd !== null) {
          try {
            restored.setSelectionRange(selStart, selEnd);
          } catch {
            // Ignore range errors on non-text inputs.
          }
        }
      }
    }

    void this.syncPreviewIcons(collectSprites(doc), seq);
  }

  private async syncLuaSandbox(): Promise<void> {
    const loadSeq = ++this.luaLoadSeq;
    this.setLuaStatus('loading', 'Running...');
    const fnName = this.getLuaFnName();
    const res = await this.luaSandbox.load({
      controlLua: this.getControlLua(),
      fnName,
      styles: this.latestDoc.styles,
      controllerLua: this.testLuaSource,
    });
    if (loadSeq !== this.luaLoadSeq || !this.luaLive) return;
    this.renderLuaConsole(res.logs);
    if (res.ok) {
      this.setLuaStatus('live', `Live (${res.handlerCount} handler${res.handlerCount === 1 ? '' : 's'})`);
      this.renderPreviewFromDoc(this.luaSandbox.getDocument(), true);
    } else {
      this.setLuaStatus('error', 'Error');
      this.renderPreviewFromDoc(this.latestDoc, false);
    }
  }

  private dispatchLuaGuiEvent(
    eventName: GuiEventName,
    nodePath: string | undefined,
    payload: Parameters<FactorioLuaSandbox['dispatchEvent']>[2] = {},
  ): boolean {
    if (!this.luaLive || !nodePath) return false;
    const res = this.luaSandbox.dispatchEvent(eventName, nodePath, payload);
    this.renderLuaConsole(res.logs);
    if (!res.ok) {
      this.setLuaStatus('error', 'Error');
    }
    if (res.mutated) {
      this.renderPreviewFromDoc(this.luaSandbox.getDocument(), true, false);
    }
    return res.mutated;
  }

  private wireEvents(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-right-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setRightTab(btn.dataset.rightTab as RightTab);
      });
    });

    this.luaFnInput.addEventListener('input', () => {
      this.setDocument(this.latestDoc);
    });

    this.btnCopyLua.addEventListener('click', () => {
      const raw = this.rightTab === 'control' ? this.getControlLua() : this.getDataLua();
      void this.bridge.copyText(raw, `${this.rightTab}.lua`);
    });

    this.btnLuaLive.addEventListener('click', () => {
      if (this.luaLive) {
        this.stopLuaSandbox(true);
      } else {
        void this.startLuaSandbox();
      }
    });

    this.btnLuaRun?.addEventListener('click', () => {
      void this.startLuaSandbox();
    });
    this.btnLuaStop?.addEventListener('click', () => this.stopLuaSandbox(true));
    this.btnLuaConsoleToggle?.addEventListener('click', () => {
      this.applyConsoleMode(this.consoleMode === 'collapsed' ? this.consoleLastOpenMode : 'collapsed');
    });
    this.btnLuaConsoleExpand?.addEventListener('click', () => {
      this.applyConsoleMode(this.consoleMode === 'expanded' ? 'normal' : 'expanded');
    });
    this.btnLuaClearLog?.addEventListener('click', () => {
      this.luaSandbox.clearLogs();
      this.renderLuaConsole([]);
    });

    this.luaEmitSwitch.querySelectorAll<HTMLButtonElement>('[data-lua-emit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.luaEmit === 'flib' ? 'flib' : 'vanilla';
        if (next === this.luaEmitFormat) return;
        this.setLuaEmitFormat(next);
      });
    });

    this.luaViewSwitch.querySelectorAll<HTMLButtonElement>('[data-lua-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.luaView === 'diff' ? 'diff' : 'code';
        if (next === this.luaViewMode) return;
        this.luaViewMode = next;
        this.luaViewSwitch.querySelectorAll<HTMLButtonElement>('[data-lua-view]').forEach((b) => {
          b.classList.toggle('active', b.dataset.luaView === this.luaViewMode);
        });
        this.updateLuaOutput();
        if (this.luaViewMode === 'diff') {
          this.luaOutputEl.querySelector('.diff-line-add, .diff-line-del')?.scrollIntoView({ block: 'center' });
        }
      });
    });

    this.btnPreviewInspect.addEventListener('click', () => {
      this.previewInspectMode = !this.previewInspectMode;
      this.btnPreviewInspect.classList.toggle('btn-active', this.previewInspectMode);
      this.previewStage.classList.toggle('is-inspect-hover', this.previewInspectMode);
      if (!this.previewInspectMode && this.lastHoveredEl) {
        this.lastHoveredEl.classList.remove('is-preview-hovered');
        this.lastHoveredEl = null;
      }
    });

    this.previewStage.addEventListener('mousemove', (e) => {
      if (!this.previewInspectMode) return;
      const hit = (e.target as HTMLElement).closest<HTMLElement>('[data-fui-line]');
      if (hit === this.lastHoveredEl) return;
      this.lastHoveredEl?.classList.remove('is-preview-hovered');
      this.lastHoveredEl = hit;
      hit?.classList.add('is-preview-hovered');
    });

    this.previewStage.addEventListener('mouseleave', () => {
      this.lastHoveredEl?.classList.remove('is-preview-hovered');
      this.lastHoveredEl = null;
    });

    this.btnScale.addEventListener('click', () => {
      this.applyScale(nextScale(this.currentScale));
    });

    const closeAllDropdowns = (except?: Element | null) => {
      this.previewStage.querySelectorAll<HTMLElement>('[data-fui-dropdown-popup]').forEach((popup) => {
        const dd = popup.closest('[data-fui-dropdown]');
        if (except && dd === except) return;
        popup.hidden = true;
        dd?.querySelector('[data-fui-dropdown-toggle]')?.setAttribute('aria-expanded', 'false');
      });
    };

    this.previewStage.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;

      if (this.previewInspectMode || e.altKey) {
        const hit = target.closest<HTMLElement>('[data-fui-line]');
        const lineNum = hit ? Number(hit.dataset.fuiLine) : 0;
        if (lineNum > 0) {
          e.preventDefault();
          e.stopPropagation();
          this.bridge.revealLine(lineNum);
          return;
        }
      }

      const sw = target.closest<HTMLElement>('[data-fui-switch]');
      if (sw && sw.getAttribute('aria-disabled') !== 'true') {
        const cur = sw.dataset.switchState ?? 'left';
        const allowNone = sw.dataset.allowNone === 'true';
        const next = allowNone
          ? (cur === 'left' ? 'none' : cur === 'none' ? 'right' : 'left')
          : (cur === 'left' ? 'right' : 'left');
        sw.dataset.switchState = next;
        const labels = sw.querySelectorAll<HTMLElement>('.fui-switch-label');
        if (labels[0]) labels[0].classList.toggle('active', next === 'left');
        if (labels[1]) labels[1].classList.toggle('active', next === 'right');
        return;
      }

      const lbItem = target.closest<HTMLButtonElement>('[data-fui-listbox-item]');
      if (lbItem) {
        const lb = lbItem.closest<HTMLElement>('[data-fui-listbox]');
        lb?.querySelectorAll('[data-fui-listbox-item]').forEach((it) => it.classList.toggle('selected', it === lbItem));
        return;
      }

      const tabBtn = target.closest<HTMLButtonElement>('[data-fui-tab-btn]');
      if (tabBtn) {
        const pane = tabBtn.closest<HTMLElement>('[data-fui-tabbed-pane]');
        if (!pane) return;
        const idx = tabBtn.dataset.fuiTabBtn;
        pane.querySelectorAll<HTMLButtonElement>(':scope > .fui-tabs > [data-fui-tab-btn]').forEach((b) => {
          b.classList.toggle('selected', b.dataset.fuiTabBtn === idx);
        });
        pane.querySelectorAll<HTMLElement>(':scope > .fui-tab-content > [data-fui-tab-panel]').forEach((panel) => {
          panel.hidden = panel.dataset.fuiTabPanel !== idx;
        });
        if (this.luaLive && pane.dataset.fuiPath && idx !== undefined) {
          this.dispatchLuaGuiEvent('on_gui_selected_tab_changed', pane.dataset.fuiPath, {
            selectedIndex: Number(idx) + 1,
          });
        }
        return;
      }

      const ddToggle = target.closest<HTMLButtonElement>('[data-fui-dropdown-toggle]');
      if (ddToggle) {
        const dd = ddToggle.closest('[data-fui-dropdown]');
        const popup = dd?.querySelector<HTMLElement>('[data-fui-dropdown-popup]');
        if (!dd || !popup) return;
        const nextOpen = popup.hidden;
        closeAllDropdowns(dd);
        popup.hidden = !nextOpen;
        ddToggle.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
        return;
      }

      const ddOpt = target.closest<HTMLButtonElement>('[data-fui-dropdown-opt]');
      if (ddOpt) {
        const dd = ddOpt.closest<HTMLElement>('[data-fui-dropdown]');
        if (!dd) return;
        const valEl = dd.querySelector<HTMLElement>('.fui-dropdown-value');
        if (valEl) valEl.textContent = ddOpt.textContent;
        dd.querySelectorAll('[data-fui-dropdown-opt]').forEach((o) => o.classList.toggle('selected', o === ddOpt));
        closeAllDropdowns();
        if (this.luaLive && dd.dataset.fuiPath && ddOpt.dataset.fuiDropdownOpt !== undefined) {
          this.dispatchLuaGuiEvent('on_gui_selection_state_changed', dd.dataset.fuiPath, {
            selectedIndex: Number(ddOpt.dataset.fuiDropdownOpt) + 1,
          });
        }
        return;
      }

      const check = target.closest<HTMLElement>('[data-fui-check]');
      if (check && !check.classList.contains('disabled')) {
        const kind = check.dataset.fuiCheck;
        let nextState = true;
        if (kind === 'radiobutton') {
          const parent = check.parentElement;
          parent?.querySelectorAll<HTMLElement>(':scope > [data-fui-check="radiobutton"]').forEach((r) => {
            const on = r === check;
            r.classList.toggle('selected', on);
            r.setAttribute('aria-checked', on ? 'true' : 'false');
          });
        } else {
          nextState = !check.classList.contains('selected');
          check.classList.toggle('selected', nextState);
          check.setAttribute('aria-checked', nextState ? 'true' : 'false');
        }
        if (this.luaLive && check.dataset.fuiPath) {
          this.dispatchLuaGuiEvent('on_gui_checked_state_changed', check.dataset.fuiPath, {
            state: nextState,
          });
        }
        return;
      }

      closeAllDropdowns();

      if (this.luaLive) {
        const clickable = target.closest<HTMLElement>(
          'button[data-fui-path]:not([data-fui-tab-btn]):not([data-fui-dropdown-toggle]):not([data-fui-dropdown-opt]), span[data-fui-path]',
        );
        if (clickable && !clickable.classList.contains('disabled') && !(clickable as HTMLButtonElement).disabled) {
          this.dispatchLuaGuiEvent('on_gui_click', clickable.dataset.fuiPath, {
            button: 2,
            alt: e.altKey,
            control: e.ctrlKey,
            shift: e.shiftKey,
          });
        }
      }
    });

    this.previewStage.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllDropdowns();
        return;
      }
      const target = e.target as HTMLElement;
      if (this.luaLive && e.key === 'Enter' && target.classList.contains('fui-textfield') && target.dataset.fuiPath) {
        this.dispatchLuaGuiEvent('on_gui_confirmed', target.dataset.fuiPath);
        return;
      }
      const check = target.closest<HTMLElement>('[data-fui-check]');
      if (check && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        check.click();
      }
    });

    type ActiveSliderDrag = {
      slider: HTMLElement;
      sliderPath: string | null;
      pointerId: number;
      updateAtClientX: (clientX: number) => void;
      flushLua: () => void;
    };
    type ActiveWindowDrag = {
      handle: HTMLElement;
      win: HTMLElement;
      pointerId: number;
      startX: number;
      startY: number;
      originX: number;
      originY: number;
    };
    let activeSliderDrag: ActiveSliderDrag | null = null;
    let activeWindowDrag: ActiveWindowDrag | null = null;

    const startSliderDrag = (slider: HTMLElement, target: HTMLElement, e: PointerEvent) => {
      if (slider.classList.contains('disabled')) return;
      const track = slider.querySelector<HTMLElement>('[data-fui-slider-track]');
      const thumb = slider.querySelector<HTMLElement>('[data-fui-slider-thumb]');
      const input = slider.querySelector<HTMLInputElement>('.fui-slider-input');
      if (!track || !thumb) return;

      const sliderPath = slider.dataset.fuiPath ?? null;
      const min = Number(slider.dataset.min ?? input?.min ?? '0');
      const max = Number(slider.dataset.max ?? input?.max ?? '100');
      const rawStep = slider.dataset.step ? Number(slider.dataset.step) : NaN;
      const step = Number.isFinite(rawStep) && rawStep > 0
        ? rawStep
        : Number.isInteger(min) && Number.isInteger(max) && max - min >= 2
          ? 1
          : 0;

      const thumbRect = thumb.getBoundingClientRect();
      const grabbedThumb = Boolean(target.closest('[data-fui-slider-thumb]'));
      const grabOffset = grabbedThumb ? e.clientX - (thumbRect.left + thumbRect.width / 2) : 0;
      let lastVal = Number(input?.value ?? min);
      let pendingLuaVal: number | null = null;
      let sliderLuaRafId = 0;

      const resolveSliderEl = () =>
        (sliderPath
          ? this.previewStage.querySelector<HTMLElement>(`[data-fui-path="${CSS.escape(sliderPath)}"]`)
          : null) ?? slider;

      const flushLua = () => {
        if (sliderLuaRafId) {
          cancelAnimationFrame(sliderLuaRafId);
          sliderLuaRafId = 0;
        }
        if (pendingLuaVal === null || !this.luaLive || !sliderPath) return;
        const nextVal = pendingLuaVal;
        pendingLuaVal = null;
        this.dispatchLuaGuiEvent('on_gui_value_changed', sliderPath, { value: nextVal });
        resolveSliderEl().classList.add('clicked');
      };

      const updateAtClientX = (clientX: number) => {
        const curSlider = resolveSliderEl();
        const curTrack = curSlider.querySelector<HTMLElement>('[data-fui-slider-track]');
        const curThumb = curSlider.querySelector<HTMLElement>('[data-fui-slider-thumb]');
        const curInput = curSlider.querySelector<HTMLInputElement>('.fui-slider-input');
        if (!curTrack || !curThumb) return;

        const tr = curTrack.getBoundingClientRect();
        const th = curThumb.getBoundingClientRect();
        const usable = Math.max(1, tr.width - th.width);
        const rawNorm = Math.max(0, Math.min(1, (clientX - grabOffset - tr.left - th.width / 2) / usable));
        let val = min + rawNorm * (max - min);
        if (step > 0) val = Math.round((val - min) / step) * step + min;
        val = Math.max(min, Math.min(max, Math.round(val * 1000) / 1000));
        const norm = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0;
        curSlider.style.setProperty('--fui-value', String(norm));
        if (curInput) curInput.value = String(val);
        curSlider.title = String(val);

        if (this.luaLive && sliderPath && val !== lastVal) {
          lastVal = val;
          pendingLuaVal = val;
          if (!sliderLuaRafId) {
            sliderLuaRafId = requestAnimationFrame(() => {
              sliderLuaRafId = 0;
              flushLua();
            });
          }
        } else {
          lastVal = val;
        }
      };

      e.preventDefault();
      if (!this.luaLive) {
        try {
          slider.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointer events in tests may not register an active pointer id.
        }
      }
      slider.classList.add('clicked');
      document.body.classList.add('fui-dragging');
      activeSliderDrag = { slider, sliderPath, pointerId: e.pointerId, updateAtClientX, flushLua };
      if (!grabbedThumb) updateAtClientX(e.clientX);
    };

    this.previewStage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      const slider = target.closest<HTMLElement>('[data-fui-slider]');
      if (slider) {
        closeAllDropdowns();
        startSliderDrag(slider, target, e);
        return;
      }
      const handle = target.closest<HTMLElement>('[data-fui-drag-handle]');
      if (handle) {
        const win =
          this.previewStage.querySelector<HTMLElement>('.fui-preview-root > [data-fui-frame]') ??
          handle.closest<HTMLElement>('[data-fui-frame]');
        if (!win) return;
        e.preventDefault();
        try {
          handle.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic pointer events without active capture target.
        }
        document.body.classList.add('fui-dragging');
        activeWindowDrag = {
          handle,
          win,
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          originX: this.windowDragOffset.x,
          originY: this.windowDragOffset.y,
        };
      }
    });

    const sig = { signal: this.listenerAbort.signal };
    window.addEventListener(
      'pointermove',
      (e) => {
        if (activeSliderDrag && e.pointerId === activeSliderDrag.pointerId) {
          activeSliderDrag.updateAtClientX(e.clientX);
          return;
        }
        if (activeWindowDrag && e.pointerId === activeWindowDrag.pointerId) {
          const scale = this.currentScale || 1;
          const dx = (e.clientX - activeWindowDrag.startX) / scale;
          const dy = (e.clientY - activeWindowDrag.startY) / scale;
          this.windowDragOffset = {
            x: Math.round(activeWindowDrag.originX + dx),
            y: Math.round(activeWindowDrag.originY + dy),
          };
          activeWindowDrag.win.style.translate = `${this.windowDragOffset.x}px ${this.windowDragOffset.y}px`;
        }
      },
      sig,
    );

    const endDrag = (e: PointerEvent) => {
      if (activeSliderDrag && e.pointerId === activeSliderDrag.pointerId) {
        activeSliderDrag.flushLua();
        const curSlider = activeSliderDrag.sliderPath
          ? this.previewStage.querySelector<HTMLElement>(`[data-fui-path="${CSS.escape(activeSliderDrag.sliderPath)}"]`)
          : activeSliderDrag.slider;
        curSlider?.classList.remove('clicked');
        activeSliderDrag.slider.classList.remove('clicked');
        try {
          if (activeSliderDrag.slider.hasPointerCapture(e.pointerId)) {
            activeSliderDrag.slider.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors for uncaptured pointers.
        }
        activeSliderDrag = null;
        document.body.classList.remove('fui-dragging');
      }
      if (activeWindowDrag && e.pointerId === activeWindowDrag.pointerId) {
        try {
          if (activeWindowDrag.handle.hasPointerCapture(e.pointerId)) {
            activeWindowDrag.handle.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors for uncaptured pointers.
        }
        activeWindowDrag = null;
        document.body.classList.remove('fui-dragging');
      }
    };
    window.addEventListener('pointerup', endDrag, sig);
    window.addEventListener('pointercancel', endDrag, sig);

    this.previewStage.addEventListener('dblclick', (e) => {
      if (!(e.target as HTMLElement).closest('[data-fui-drag-handle]')) return;
      this.windowDragOffset = { x: 0, y: 0 };
      const win = this.previewStage.querySelector<HTMLElement>('.fui-preview-root > [data-fui-frame]');
      if (win) win.style.translate = '';
    });

    this.previewStage.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.classList.contains('fui-textfield')) {
        if (this.luaLive && input.dataset.fuiPath) {
          this.dispatchLuaGuiEvent('on_gui_text_changed', input.dataset.fuiPath, { text: input.value });
        }
        return;
      }
      if (!input.classList.contains('fui-slider-input')) return;
      const slider = input.closest<HTMLElement>('[data-fui-slider]');
      if (!slider) return;
      const min = Number(input.min || '0');
      const max = Number(input.max || '100');
      const val = Number(input.value || '0');
      const norm = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0;
      slider.style.setProperty('--fui-value', String(norm));
      if (this.luaLive && slider.dataset.fuiPath) {
        this.dispatchLuaGuiEvent('on_gui_value_changed', slider.dataset.fuiPath, { value: val });
      }
    });

    document.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement;
        if (!target.closest('[data-fui-dropdown]')) {
          closeAllDropdowns();
        }
      },
      sig,
    );
  }
}
