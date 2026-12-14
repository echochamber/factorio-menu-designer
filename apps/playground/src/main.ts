import './styles.css';
import {
  detectBlueprintFormat,
  parseBlueprintAuto,
  serializeBlueprint,
  type BlueprintDocument,
  type BlueprintFormat,
} from '@echochamber/factorio-menu-designer';
import {
  DEFAULT_TEST_LUA,
  SAMPLES,
  collectSpritesInDoc,
  diffLines,
  findElementAtCursor,
  findEnumPropAtCursor,
  findExtraSpriteAttrAtCursor,
  findRichTextCursorContext,
  findStyleDefAtCursor,
  formatLua,
  formatMarkup,
  isEditableEventTarget,
  resolveSlashSearchTarget,
  type AnchorRectLike,
  type EnumPropAtCursor,
  type ExtraSpriteAttrAtCursor,
  type PickerOpenRequest,
  type RichTextCursorContext,
  type SelectedElement,
  type StyleDefAtCursor,
  type TextEditSpan,
  type WorkbenchHostBridge,
  type WorkbenchStorageAdapter,
} from '@factorio-menu-designer/editor-core';
import {
  CatalogBrowserController,
  DocsModalController,
  PickerSuiteController,
  PreviewWorkbenchController,
  WireframeFallbackProvider,
  mountSharedOverlays,
  setLuaWasmUrl,
  type AssetProvider,
  type PackManifestLite,
  type SavedCheckpoint,
} from '@factorio-menu-designer/workbench-ui';
import glueWasmUrl from 'wasmoon/dist/glue.wasm?url';
import { CodeEditor } from './code-editor.js';
import { type DirectoryHandleLike, getShowDirectoryPicker } from './fs-types.js';
import { loadHandle, saveHandle } from './idb.js';
import { LocalFolderAssetProvider } from './local-folder-assets.js';
import { listPrototypeFiles, type WatchStop, watchDirectory } from './watcher.js';

setLuaWasmUrl(glueWasmUrl);
mountSharedOverlays();

const EXAMPLE_SOURCE_PREFIX = 'fui-playground:example:v2:';
const ACTIVE_EXAMPLE_KEY = 'fui-playground:template:v1';
const TEST_LUA_STORAGE_PREFIX = 'fui-playground:testlua:v1:';
const CHECKPOINT_STORAGE_PREFIX = 'fui-playground:checkpoint:v1:';
const CONSOLE_MODE_STORAGE_KEY = 'fui-playground:console-mode:v1';

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const kitStatusEl = el<HTMLSpanElement>('kit-status');
const btnOpenKit = el<HTMLButtonElement>('btn-open-kit');
const btnReconnectKit = el<HTMLButtonElement>('btn-reconnect-kit');
const btnOpenProto = el<HTMLButtonElement>('btn-open-proto');
const btnReconnectProto = el<HTMLButtonElement>('btn-reconnect-proto');
const watchStatusEl = el<HTMLSpanElement>('watch-status');
const btnStopWatch = el<HTMLButtonElement>('btn-stop-watch');
const browserBanner = el<HTMLDivElement>('browser-banner');

const sourceSelect = el<HTMLSelectElement>('source-select');
const btnSaveFile = el<HTMLButtonElement>('btn-save-file');
const checkpointCtrlWrap = el<HTMLDivElement>('checkpoint-ctrl-wrap');
const btnCheckpoint = el<HTMLButtonElement>('btn-checkpoint');
const btnCheckpointInfo = el<HTMLButtonElement>('btn-checkpoint-info');
const checkpointInfoTip = el<HTMLDivElement>('checkpoint-info-tip');
const btnRestoreCheckpoint = el<HTMLButtonElement>('btn-restore-checkpoint');
const restoreConfirmModal = el<HTMLDivElement>('restore-confirm-modal');
const restoreConfirmBody = el<HTMLParagraphElement>('restore-confirm-body');
const restoreConfirmMeta = el<HTMLDivElement>('restore-confirm-meta');
const btnRestoreCancel = el<HTMLButtonElement>('btn-restore-cancel');
const btnRestoreConfirm = el<HTMLButtonElement>('btn-restore-confirm');
const btnResetSource = el<HTMLButtonElement>('btn-reset-source');
const leftEditorPanel = el<HTMLDivElement>('left-editor');
const editorSelectionHint = el<HTMLSpanElement>('editor-selection-hint');
const editorDirtyDot = el<HTMLSpanElement>('editor-dirty-dot');
const btnFormatMarkup = el<HTMLButtonElement>('btn-format-markup');
const btnDocsMarkup = el<HTMLButtonElement>('btn-docs-markup');
const sourceEditorHost = el<HTMLDivElement>('source-editor');

const editorContextBar = el<HTMLDivElement>('editor-context-bar');
const btnCtxStyle = el<HTMLButtonElement>('btn-ctx-style');
const btnCtxSprite = el<HTMLButtonElement>('btn-ctx-sprite');
const btnCtxFont = el<HTMLButtonElement>('btn-ctx-font');
const btnCtxColor = el<HTMLButtonElement>('btn-ctx-color');
const btnCtxRichText = el<HTMLButtonElement>('btn-ctx-richtext');
const ctxEnumSelect = el<HTMLSelectElement>('ctx-enum-select');

const btnLuaResetScript = el<HTMLButtonElement>('btn-lua-reset-script');
const btnFormatLua = el<HTMLButtonElement>('btn-format-lua');
const btnDocsLua = el<HTMLButtonElement>('btn-docs-lua');
const luaTestEditorHost = el<HTMLDivElement>('lua-test-editor');
const toastEl = el<HTMLDivElement>('toast');

const storageAdapter: WorkbenchStorageAdapter = {
  getItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore quota or storage restriction errors.
    }
  },
  removeItem(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors.
    }
  },
};

let protoDir: DirectoryHandleLike | null = null;
let watchedFiles: string[] = [];
let activeSourceKind: 'example' | 'file' = 'example';
let activeExampleId = SAMPLES[0]!.id;
let activeProtoFile: string | null = null;
let activeBlueprintFormat: BlueprintFormat = 'lua';
let diskWatcher: WatchStop | null = null;
let diskDirty = false;
let toastTimer: ReturnType<typeof setTimeout> | undefined;
let renderDebounceTimer: ReturnType<typeof setTimeout> | undefined;
let persistDebounceTimer: ReturnType<typeof setTimeout> | undefined;
let scrollBarRafId = 0;
let cachedCheckpointKey = '';
let cachedCheckpoint: SavedCheckpoint | null = null;

let markupEditor!: CodeEditor;
let luaEditor!: CodeEditor;
let workbench!: PreviewWorkbenchController;
let docsModal!: DocsModalController;
let pickers!: PickerSuiteController;
let catalogBrowser!: CatalogBrowserController;

let selectedElement: SelectedElement | null = null;
let selectedStyleDef: StyleDefAtCursor | null = null;
let activeEnumProp: EnumPropAtCursor | null = null;
let activeExtraSpriteAttr: ExtraSpriteAttrAtCursor | null = null;
let activeRichTextCtx: RichTextCursorContext | null = null;

function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 1700);
}

async function copyText(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Copied ${label}`);
  } catch {
    showToast('Clipboard unavailable');
  }
}

const hostBridge: WorkbenchHostBridge = {
  applyEdit(edit: TextEditSpan) {
    markupEditor.applySpan(edit.from, edit.to, edit.insert, edit.nextCursor);
  },
  revealLine(lineNum: number) {
    if (leftEditorPanel.hidden) {
      document.querySelector<HTMLButtonElement>('[data-left-tab="editor"]')?.click();
    }
    markupEditor.goToLine(lineNum);
  },
  copyText(text: string, label: string) {
    return copyText(text, label);
  },
  showToast(msg: string) {
    showToast(msg);
  },
};

function luaContextKey(): string {
  if (activeSourceKind === 'file' && activeProtoFile) return `file:${activeProtoFile}`;
  return `tpl:${activeExampleId}`;
}

function loadCheckpoint(): SavedCheckpoint | null {
  const ctxKey = luaContextKey();
  if (ctxKey === cachedCheckpointKey) return cachedCheckpoint;
  cachedCheckpointKey = ctxKey;
  const raw = storageAdapter.getItem(CHECKPOINT_STORAGE_PREFIX + ctxKey);
  if (!raw) {
    cachedCheckpoint = null;
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<SavedCheckpoint>;
    if (typeof parsed.source !== 'string') {
      cachedCheckpoint = null;
      return null;
    }
    const format: BlueprintFormat =
      parsed.format === 'html' || parsed.format === 'yaml' ? parsed.format : 'lua';
    cachedCheckpoint = { source: parsed.source, format, savedAt: Number(parsed.savedAt) || Date.now() };
    return cachedCheckpoint;
  } catch {
    cachedCheckpoint = null;
    return null;
  }
}

function saveCheckpoint() {
  const ctxKey = luaContextKey();
  const cp: SavedCheckpoint = {
    source: markupEditor.getValue(),
    format: activeBlueprintFormat,
    savedAt: Date.now(),
  };
  cachedCheckpointKey = ctxKey;
  cachedCheckpoint = cp;
  storageAdapter.setItem(CHECKPOINT_STORAGE_PREFIX + ctxKey, JSON.stringify(cp));
  workbench.setCheckpoint(cp);
  updateSourceBarState();
  showToast('Checkpoint saved');
}

let checkpointInfoPinned = false;

function setCheckpointInfoOpen(open: boolean, pinned = checkpointInfoPinned) {
  checkpointInfoPinned = open ? pinned : false;
  checkpointInfoTip.hidden = !open;
  btnCheckpointInfo.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function closeRestoreConfirmModal() {
  restoreConfirmModal.hidden = true;
}

function openRestoreConfirmModal() {
  const cp = loadCheckpoint();
  if (!cp) return;
  setCheckpointInfoOpen(false);
  const when = cp.savedAt
    ? new Date(cp.savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : 'earlier';
  const formatSwitch =
    cp.format !== activeBlueprintFormat
      ? ` The editor syntax will also switch back from ${activeBlueprintFormat.toUpperCase()} to ${cp.format.toUpperCase()}.`
      : '';
  restoreConfirmBody.textContent =
    `This will overwrite your current menu edits in the editor with the checkpoint you saved at ${when}, undoing any changes made since then.${formatSwitch}`;

  const delta = diffLines(cp.source, markupEditor.getValue());
  const addedSince = delta.filter((l) => l.kind === 'add').length;
  const removedSince = delta.filter((l) => l.kind === 'del').length;
  const metaParts = [
    `Saved: ${when}`,
    `Syntax: ${cp.format.toUpperCase()}`,
    `Changes to undo: +${addedSince} / -${removedSince} lines`,
  ];
  restoreConfirmMeta.replaceChildren(
    ...metaParts.map((part) => {
      const span = document.createElement('span');
      span.textContent = part;
      return span;
    }),
  );
  restoreConfirmModal.hidden = false;
  btnRestoreCancel.focus();
}

function restoreCheckpoint() {
  const cp = loadCheckpoint();
  closeRestoreConfirmModal();
  if (!cp) return;
  if (cp.format !== activeBlueprintFormat) {
    setBlueprintFormat(cp.format, false);
  }
  markupEditor.setValue(cp.source);
  persistEditorBuffer();
  renderBlueprint();
  showToast('Restored checkpoint');
}

function starterTestLuaForContext(): string {
  if (activeSourceKind === 'file' && activeProtoFile) return DEFAULT_TEST_LUA;
  return SAMPLES.find((s) => s.id === activeExampleId)?.testLua ?? DEFAULT_TEST_LUA;
}

function loadTestLuaForContext() {
  const saved = storageAdapter.getItem(TEST_LUA_STORAGE_PREFIX + luaContextKey());
  const code = saved ?? starterTestLuaForContext();
  luaEditor.setValue(code);
  workbench.setTestLuaSource(code, false);
}

function formatForFileName(name: string): BlueprintFormat {
  const lower = name.toLowerCase();
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  return 'lua';
}

function setBlueprintFormat(next: BlueprintFormat, convertBuffer: boolean) {
  if (convertBuffer && next !== activeBlueprintFormat) {
    const currentText = markupEditor.getValue();
    if (currentText.trim()) {
      const parsed = parseBlueprintAuto(currentText, activeBlueprintFormat);
      const hasErrors = parsed.diagnostics.some((d) => d.severity === 'error');
      if (hasErrors) {
        showToast('Fix syntax errors before converting format');
        return;
      }
      const converted = serializeBlueprint(parsed, next);
      activeBlueprintFormat = next;
      markupEditor.setLanguage(next);
      document.querySelectorAll<HTMLButtonElement>('[data-bp-format]').forEach((b) => {
        b.classList.toggle('active', b.dataset.bpFormat === next);
      });
      markupEditor.applyEdit(converted, 0);
      showToast(`Converted to ${next.toUpperCase()}`);
      return;
    }
  }

  activeBlueprintFormat = next;
  markupEditor.setLanguage(next);
  document.querySelectorAll<HTMLButtonElement>('[data-bp-format]').forEach((b) => {
    b.classList.toggle('active', b.dataset.bpFormat === next);
  });
}

function formatMarkupEditor() {
  const current = markupEditor.getValue();
  let formatted = current;
  if (activeBlueprintFormat === 'html') {
    formatted = formatMarkup(current);
  } else if (activeBlueprintFormat === 'yaml') {
    const parsed = parseBlueprintAuto(current, 'yaml');
    if (parsed.diagnostics.some((d) => d.severity === 'error')) {
      showToast('Fix YAML syntax errors before formatting');
      return;
    }
    formatted = serializeBlueprint(parsed, 'yaml');
  } else {
    formatted = formatLua(current);
  }

  if (formatted === current) {
    showToast('Already formatted');
    return;
  }
  markupEditor.applyEdit(formatted);
  showToast(`Formatted ${activeBlueprintFormat.toUpperCase()}`);
}

function formatLuaEditor() {
  const current = luaEditor.getValue();
  const formatted = formatLua(current);
  if (formatted === current) {
    showToast('Lua already formatted');
    return;
  }
  luaEditor.applyEdit(formatted);
  showToast('Formatted Lua');
}

function getExampleBuffer(id: string): string {
  const sample = SAMPLES.find((s) => s.id === id) ?? SAMPLES[0]!;
  return storageAdapter.getItem(EXAMPLE_SOURCE_PREFIX + sample.id) ?? sample.source;
}

function rebuildSourceSelect() {
  const frag = document.createDocumentFragment();

  if (protoDir) {
    const fileGroup = document.createElement('optgroup');
    fileGroup.label = `Folder: ${protoDir.name}`;
    if (watchedFiles.length) {
      for (const f of watchedFiles) {
        fileGroup.appendChild(new Option(f, `file:${f}`));
      }
    } else {
      const emptyOpt = new Option('(no *.fui.lua files)', '');
      emptyOpt.disabled = true;
      fileGroup.appendChild(emptyOpt);
    }
    frag.appendChild(fileGroup);
  }

  const exampleGroup = document.createElement('optgroup');
  exampleGroup.label = 'Examples';
  for (const s of SAMPLES) {
    exampleGroup.appendChild(new Option(s.label, `example:${s.id}`));
  }
  frag.appendChild(exampleGroup);

  sourceSelect.replaceChildren(frag);
  sourceSelect.value =
    activeSourceKind === 'file' && activeProtoFile
      ? `file:${activeProtoFile}`
      : `example:${activeExampleId}`;
}

function updateSourceBarState() {
  const inFile = activeSourceKind === 'file' && Boolean(activeProtoFile);
  btnSaveFile.hidden = !inFile;
  btnSaveFile.disabled = !inFile || !diskDirty;

  const cp = loadCheckpoint();
  btnRestoreCheckpoint.hidden = !cp;
  if (cp) {
    const timeStr = new Date(cp.savedAt ?? Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    btnRestoreCheckpoint.title = `Restore checkpoint from ${timeStr}`;
    btnRestoreCheckpoint.disabled = cp.source === markupEditor.getValue() && cp.format === activeBlueprintFormat;
  }

  if (inFile) {
    btnResetSource.textContent = 'Revert';
    btnResetSource.title = 'Discard unsaved edits and reload from disk';
    btnResetSource.disabled = !diskDirty;
    editorDirtyDot.hidden = !diskDirty;
  } else {
    btnResetSource.textContent = 'Reset';
    btnResetSource.title = 'Restore starter markup for this example';
    const starter = SAMPLES.find((s) => s.id === activeExampleId)?.source ?? '';
    const modified = markupEditor.getValue() !== starter;
    btnResetSource.disabled = !modified;
    editorDirtyDot.hidden = true;
  }

  btnStopWatch.hidden = !protoDir;
  watchStatusEl.hidden = !protoDir;
}

function toAnchorRect(r: DOMRect | null): AnchorRectLike | null {
  if (!r) return null;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

function activeContextAnchorCoords(): DOMRect | null {
  if (!selectedElement) return null;
  if (selectedElement.format === 'yaml' || selectedElement.format === 'lua') {
    return markupEditor.getLineAnchorCoords(markupEditor.getCursor());
  }
  return markupEditor.getOffsetCoords(selectedElement.tagStart);
}

function activeTagAnchorRect(): AnchorRectLike | null {
  if (selectedElement) {
    const offset =
      selectedElement.format === 'yaml' || selectedElement.format === 'lua'
        ? markupEditor.getCursor()
        : selectedElement.tagStart;
    const lineRect = markupEditor.getLineAnchorCoords(offset);
    if (lineRect) return toAnchorRect(lineRect);
  }
  return toAnchorRect(markupEditor.getLineAnchorCoords(markupEditor.getCursor()));
}

function highlightContextTarget(kind: 'style' | 'sprite', emphasizeLine = false) {
  const sel = selectedElement;
  if (!sel) {
    markupEditor.setTargetHighlight(null);
    return;
  }
  if (kind === 'sprite' && sel.spriteValueStart !== null && sel.spriteValueEnd !== null) {
    markupEditor.setTargetHighlight({ from: sel.spriteValueStart, to: sel.spriteValueEnd, kind: 'sprite', emphasizeLine });
    return;
  }
  if (kind === 'style' && sel.styleValueStart !== null && sel.styleValueEnd !== null) {
    markupEditor.setTargetHighlight({ from: sel.styleValueStart, to: sel.styleValueEnd, kind: 'style', emphasizeLine });
    return;
  }
  markupEditor.setTargetHighlight({
    from: sel.highlightStart,
    to: sel.highlightEnd,
    kind,
    emphasizeLine,
  });
}

function syncEditorContextBar() {
  const anyPickerOpen = pickers.isAnyOpen();
  if (pickers.isStyleOpen()) {
    highlightContextTarget('style', true);
  } else if (pickers.isSpriteOpen()) {
    highlightContextTarget('sprite', true);
  } else if (!anyPickerOpen) {
    markupEditor.setTargetHighlight(null);
  }

  const hasContext = Boolean(selectedElement || selectedStyleDef || activeEnumProp || activeExtraSpriteAttr || activeRichTextCtx);
  if (!hasContext || leftEditorPanel.hidden || anyPickerOpen || docsModal.isOpen()) {
    editorContextBar.hidden = true;
    return;
  }

  const tagCoords =
    activeContextAnchorCoords() ??
    (selectedStyleDef ? markupEditor.getOffsetCoords(selectedStyleDef.tagStart) : null) ??
    markupEditor.getOffsetCoords(markupEditor.getCursor());
  if (!tagCoords) {
    editorContextBar.hidden = true;
    markupEditor.setTargetHighlight(null);
    return;
  }

  const showStyle = Boolean(selectedElement || (selectedStyleDef && selectedStyleDef.styleType));
  btnCtxStyle.hidden = !showStyle;
  if (selectedElement) {
    btnCtxStyle.title = `Pick style for <${selectedElement.tag}> (Cmd+.)`;
  } else if (selectedStyleDef) {
    btnCtxStyle.title = `Pick parent style for <fui-style> (${selectedStyleDef.styleType})`;
  }

  const showSprite = Boolean((selectedElement && selectedElement.supportsSprite) || activeExtraSpriteAttr);
  btnCtxSprite.hidden = !showSprite;
  if (activeExtraSpriteAttr) {
    btnCtxSprite.title = `Pick ${activeExtraSpriteAttr.attrName}`;
  } else if (selectedElement?.supportsSprite) {
    btnCtxSprite.title = `Pick sprite for <${selectedElement.tag}> (Cmd+Shift+.)`;
  }

  btnCtxFont.hidden = !selectedStyleDef;
  btnCtxColor.hidden = !selectedStyleDef;
  btnCtxRichText.hidden = !activeRichTextCtx;

  if (activeEnumProp) {
    ctxEnumSelect.hidden = false;
    ctxEnumSelect.title = `Set ${activeEnumProp.attrName}`;
    ctxEnumSelect.replaceChildren(
      ...activeEnumProp.options.map((opt) => new Option(opt, opt, false, opt === activeEnumProp!.currentValue)),
    );
  } else {
    ctxEnumSelect.hidden = true;
  }

  editorContextBar.hidden = false;
  const barW = editorContextBar.offsetWidth || 112;
  const barH = editorContextBar.offsetHeight || 24;
  const scroller = markupEditor.getScrollerRect();

  const left = Math.max(scroller.left + 6, Math.min(tagCoords.left, scroller.right - barW - 8));
  const aboveTop = tagCoords.top - barH - 4;
  const top = aboveTop >= scroller.top + 4 ? aboveTop : Math.min(tagCoords.bottom + 4, scroller.bottom - barH - 4);

  editorContextBar.style.left = `${Math.round(left)}px`;
  editorContextBar.style.top = `${Math.round(top)}px`;
  markupEditor.repositionHoverTooltip();
  requestAnimationFrame(() => markupEditor.repositionHoverTooltip());
}

function updateSelectionHint() {
  if (selectedElement) {
    const suffix = selectedElement.currentStyle ?? `${selectedElement.effectiveStyle} (default)`;
    editorSelectionHint.textContent =
      selectedElement.supportsSprite && selectedElement.currentSprite
        ? `<${selectedElement.tag}> · ${selectedElement.currentSprite} · ${suffix}`
        : `<${selectedElement.tag}> · ${suffix}`;
  } else {
    editorSelectionHint.textContent = '';
  }
  syncEditorContextBar();
}

function syncSelectedElementFromCursor() {
  const src = markupEditor.getValue();
  const cursor = markupEditor.getCursor();
  const prevKey = selectedElement
    ? `${selectedElement.format}:${selectedElement.tag}:${selectedElement.tagStart}:${selectedElement.currentStyle ?? ''}:${selectedElement.currentSprite ?? ''}`
    : '';
  selectedElement = findElementAtCursor(src, cursor, activeBlueprintFormat);
  selectedStyleDef = activeBlueprintFormat === 'html' ? findStyleDefAtCursor(src, cursor) : null;
  activeEnumProp = findEnumPropAtCursor(src, cursor, activeBlueprintFormat);
  activeExtraSpriteAttr = findExtraSpriteAttrAtCursor(src, cursor);
  activeRichTextCtx = findRichTextCursorContext(src, cursor);
  const nextKey = selectedElement
    ? `${selectedElement.format}:${selectedElement.tag}:${selectedElement.tagStart}:${selectedElement.currentStyle ?? ''}:${selectedElement.currentSprite ?? ''}`
    : '';

  updateSelectionHint();
  catalogBrowser.updateStyleSelectionBar();

  if (prevKey !== nextKey) {
    catalogBrowser.onSelectionChanged();
    pickers.onSelectionChanged();
  }
}

function persistEditorBuffer() {
  clearTimeout(persistDebounceTimer);
  if (activeSourceKind === 'file' && activeProtoFile) {
    diskDirty = true;
  } else {
    storageAdapter.setItem(EXAMPLE_SOURCE_PREFIX + activeExampleId, markupEditor.getValue());
  }
}

function schedulePersistEditorBuffer() {
  if (activeSourceKind === 'file' && activeProtoFile) {
    diskDirty = true;
    return;
  }
  clearTimeout(persistDebounceTimer);
  const exampleId = activeExampleId;
  persistDebounceTimer = setTimeout(() => {
    if (activeSourceKind === 'example' && activeExampleId === exampleId) {
      storageAdapter.setItem(EXAMPLE_SOURCE_PREFIX + exampleId, markupEditor.getValue());
    }
  }, 400);
}

function renderBlueprint() {
  clearTimeout(renderDebounceTimer);
  const doc: BlueprintDocument = parseBlueprintAuto(markupEditor.getValue(), activeBlueprintFormat);
  workbench.setDocument(doc);
  updateSourceBarState();
  syncSelectedElementFromCursor();
}

function scheduleRenderBlueprint() {
  clearTimeout(renderDebounceTimer);
  renderDebounceTimer = setTimeout(() => {
    renderBlueprint();
  }, 120);
}

function openStylePickerRequest(): PickerOpenRequest | null {
  if (selectedElement) {
    return { mode: 'style', selectedElement, anchorRect: activeTagAnchorRect() };
  }
  if (selectedStyleDef && selectedStyleDef.styleType) {
    return { mode: 'style-parent', styleDef: selectedStyleDef, anchorRect: activeTagAnchorRect() };
  }
  return null;
}

function openSpritePickerRequest(): PickerOpenRequest | null {
  const inFileSprites = collectSpritesInDoc(workbench.getDocument());
  if (activeExtraSpriteAttr) {
    return {
      mode: 'extra-sprite',
      selectedElement,
      extraAttr: activeExtraSpriteAttr,
      inFileSprites,
      anchorRect: activeTagAnchorRect(),
    };
  }
  if (selectedElement?.supportsSprite) {
    return { mode: 'sprite', selectedElement, inFileSprites, anchorRect: activeTagAnchorRect() };
  }
  if (activeRichTextCtx) {
    return {
      mode: 'rich-text-icon',
      selectedElement,
      richText: activeRichTextCtx,
      inFileSprites,
      anchorRect: activeTagAnchorRect(),
    };
  }
  return null;
}

async function applyProvider(next: AssetProvider) {
  try {
    await workbench.applyProvider(next);
    updateSourceBarState();
    syncSelectedElementFromCursor();
  } catch (err) {
    showToast((err as Error).message);
  }
}

function onProviderApplied(nextManifest: PackManifestLite, active: AssetProvider) {
  const iconCount = Object.keys(nextManifest.icons).length;
  const styleCount = Object.keys(nextManifest.styles ?? {}).length;
  if (active.mode === 'local') {
    const ver = nextManifest.made_from?.game_version ?? 'local';
    kitStatusEl.textContent = `Factorio ${ver}`;
    kitStatusEl.title = `${iconCount} icons, ${styleCount} styles`;
    kitStatusEl.className = 'status-text status-ok';
    btnOpenKit.textContent = 'Change Kit';
    btnOpenKit.classList.remove('btn-primary');
    btnReconnectKit.hidden = true;
  } else {
    kitStatusEl.textContent = 'Wireframe';
    kitStatusEl.title = 'Open an extracted Factorio kit folder for game art';
    kitStatusEl.className = 'status-text';
    btnOpenKit.textContent = 'Open Kit';
    btnOpenKit.classList.add('btn-primary');
  }
  pickers.refreshSpriteCatalog();
  catalogBrowser.populate();
}

function selectExample(id: string) {
  const sample = SAMPLES.find((s) => s.id === id) ?? SAMPLES[0]!;
  activeSourceKind = 'example';
  activeExampleId = sample.id;
  storageAdapter.setItem(ACTIVE_EXAMPLE_KEY, activeExampleId);
  diskDirty = false;
  workbench.resetWindowDrag();
  workbench.clearPreviewState();
  const buf = getExampleBuffer(sample.id);
  setBlueprintFormat(detectBlueprintFormat(buf), false);
  markupEditor.setValue(buf, 0);
  loadTestLuaForContext();
  workbench.setCheckpoint(loadCheckpoint());
  rebuildSourceSelect();
  renderBlueprint();
}

async function refreshProtoFiles(selectFirstIfNone = false) {
  if (!protoDir) return;
  watchedFiles = await listPrototypeFiles(protoDir);
  if (selectFirstIfNone && watchedFiles.length) {
    activeSourceKind = 'file';
    activeProtoFile = watchedFiles[0]!;
  } else if (activeSourceKind === 'file' && activeProtoFile && !watchedFiles.includes(activeProtoFile)) {
    activeProtoFile = watchedFiles[0] ?? null;
    if (!activeProtoFile) activeSourceKind = 'example';
  }
  rebuildSourceSelect();
}

async function loadActiveProtoFile(force = false) {
  if (!protoDir || !activeProtoFile) return;
  if (activeSourceKind !== 'file' && !force) return;
  if (diskDirty && !force) return;
  try {
    const fh = await protoDir.getFileHandle(activeProtoFile);
    const file = await fh.getFile();
    const text = await file.text();
    activeSourceKind = 'file';
    if (text !== markupEditor.getValue() || force) {
      if (force) workbench.clearPreviewState();
      setBlueprintFormat(formatForFileName(activeProtoFile), false);
      markupEditor.setValue(text, 0);
      diskDirty = false;
      loadTestLuaForContext();
      workbench.setCheckpoint(loadCheckpoint());
      rebuildSourceSelect();
      renderBlueprint();
    }
  } catch (err) {
    showToast(`Read failed: ${(err as Error).message}`);
  }
}

async function attachProtoDir(dir: DirectoryHandleLike) {
  diskWatcher?.stop();
  protoDir = dir;
  diskDirty = false;
  workbench.resetWindowDrag();
  btnReconnectProto.hidden = true;
  await refreshProtoFiles(true);
  if (activeSourceKind === 'file' && activeProtoFile) {
    await loadActiveProtoFile(true);
  } else {
    updateSourceBarState();
  }
  diskWatcher = await watchDirectory(dir, () => {
    void refreshProtoFiles(false).then(() => loadActiveProtoFile(false));
  });
  watchStatusEl.hidden = false;
  watchStatusEl.textContent = `Watching ${dir.name}`;
  watchStatusEl.title = `Watched via ${diskWatcher.method}`;
  btnStopWatch.hidden = false;
}

function disconnectProtoDir() {
  diskWatcher?.stop();
  diskWatcher = null;
  protoDir = null;
  watchedFiles = [];
  activeProtoFile = null;
  diskDirty = false;
  watchStatusEl.hidden = true;
  btnStopWatch.hidden = true;
  if (activeSourceKind === 'file') {
    selectExample(activeExampleId);
  } else {
    rebuildSourceSelect();
    updateSourceBarState();
  }
}

async function openKitPicker() {
  const picker = getShowDirectoryPicker();
  if (!picker) return;
  try {
    const dir = await picker({ id: 'factorio-ui-kit-dir', mode: 'read' });
    await saveHandle('kit-dir', dir);
    await applyProvider(new LocalFolderAssetProvider(dir, dir.name));
  } catch (e) {
    if ((e as DOMException).name !== 'AbortError') showToast((e as Error).message);
  }
}

async function openProtoPicker() {
  const picker = getShowDirectoryPicker();
  if (!picker) return;
  try {
    const dir = await picker({ id: 'factorio-ui-proto-dir', mode: 'readwrite' });
    await saveHandle('proto-dir', dir);
    await attachProtoDir(dir);
  } catch (e) {
    if ((e as DOMException).name !== 'AbortError') showToast((e as Error).message);
  }
}

async function restoreSavedHandles() {
  const savedKit = await loadHandle('kit-dir');
  if (savedKit) {
    const state = (await savedKit.queryPermission?.({ mode: 'read' })) ?? 'prompt';
    if (state === 'granted') {
      await applyProvider(new LocalFolderAssetProvider(savedKit, savedKit.name));
    } else {
      btnReconnectKit.hidden = false;
      btnReconnectKit.textContent = `Reconnect ${savedKit.name}`;
      btnReconnectKit.onclick = async () => {
        const res = await savedKit.requestPermission?.({ mode: 'read' });
        if (res === 'granted') await applyProvider(new LocalFolderAssetProvider(savedKit, savedKit.name));
      };
    }
  }

  const savedProto = await loadHandle('proto-dir');
  if (savedProto) {
    const state = (await savedProto.queryPermission?.({ mode: 'read' })) ?? 'prompt';
    if (state === 'granted') {
      await attachProtoDir(savedProto);
    } else {
      btnReconnectProto.hidden = false;
      btnReconnectProto.textContent = `Reconnect ${savedProto.name}`;
      btnReconnectProto.onclick = async () => {
        const res = await savedProto.requestPermission?.({ mode: 'readwrite' });
        if (res === 'granted') await attachProtoDir(savedProto);
      };
    }
  }
}

function wireEvents() {
  document.querySelectorAll<HTMLButtonElement>('[data-left-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.leftTab!;
      document.querySelectorAll<HTMLButtonElement>('[data-left-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      el('left-editor').hidden = target !== 'editor';
      el('left-lua').hidden = target !== 'lua';
      el('left-icons').hidden = target !== 'icons';
      el('left-styles').hidden = target !== 'styles';
      if (target !== 'editor') {
        pickers.closeAll();
      }
      syncEditorContextBar();
      if (target === 'styles') {
        catalogBrowser.refreshIfVisible();
      }
      if (target === 'lua') {
        workbench.ensureLuaLiveOnTabSwitch();
      }
    });
  });

  sourceSelect.addEventListener('change', () => {
    const val = sourceSelect.value;
    if (val.startsWith('example:')) {
      selectExample(val.slice('example:'.length));
    } else if (val.startsWith('file:')) {
      activeProtoFile = val.slice('file:'.length);
      activeSourceKind = 'file';
      diskDirty = false;
      workbench.resetWindowDrag();
      void loadActiveProtoFile(true);
    }
  });

  btnSaveFile.addEventListener('click', async () => {
    if (!protoDir || !activeProtoFile || activeSourceKind !== 'file') return;
    try {
      const fh = await protoDir.getFileHandle(activeProtoFile);
      if (!fh.createWritable) throw new Error('Directory handle is read-only');
      const w = await fh.createWritable();
      await w.write(markupEditor.getValue());
      await w.close();
      diskDirty = false;
      updateSourceBarState();
      showToast(`Saved ${activeProtoFile}`);
    } catch (err) {
      showToast(`Save failed: ${(err as Error).message}`);
    }
  });

  btnResetSource.addEventListener('click', () => {
    if (activeSourceKind === 'file' && activeProtoFile) {
      diskDirty = false;
      void loadActiveProtoFile(true);
      showToast(`Reverted ${activeProtoFile}`);
      return;
    }
    const sample = SAMPLES.find((s) => s.id === activeExampleId) ?? SAMPLES[0]!;
    storageAdapter.removeItem(EXAMPLE_SOURCE_PREFIX + sample.id);
    workbench.resetWindowDrag();
    workbench.clearPreviewState();
    setBlueprintFormat(detectBlueprintFormat(sample.source), false);
    markupEditor.setValue(sample.source, 0);
    renderBlueprint();
    showToast(`Reset ${sample.label}`);
  });

  document.querySelectorAll<HTMLButtonElement>('[data-bp-format]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setBlueprintFormat(btn.dataset.bpFormat as BlueprintFormat, true);
    });
  });

  btnFormatMarkup.addEventListener('click', formatMarkupEditor);
  btnFormatLua.addEventListener('click', formatLuaEditor);
  btnDocsMarkup.addEventListener('click', () => {
    docsModal.open(selectedElement ? selectedElement.tag : 'fui-frame');
  });
  btnDocsLua.addEventListener('click', () => docsModal.open('on_gui_click'));

  btnLuaResetScript.addEventListener('click', () => {
    const starter = starterTestLuaForContext();
    luaEditor.setValue(starter, 0);
    storageAdapter.removeItem(TEST_LUA_STORAGE_PREFIX + luaContextKey());
    workbench.setTestLuaSource(starter, false);
    if (workbench.isLuaLive()) void workbench.startLuaSandbox();
    showToast('Restored starter Lua script');
  });

  btnCheckpoint.addEventListener('click', saveCheckpoint);
  btnCheckpointInfo.addEventListener('click', (e) => {
    e.stopPropagation();
    if (checkpointInfoPinned) {
      setCheckpointInfoOpen(false, false);
    } else {
      setCheckpointInfoOpen(true, true);
    }
  });
  btnCheckpointInfo.addEventListener('mouseenter', () => {
    if (!checkpointInfoPinned) setCheckpointInfoOpen(true, false);
  });
  checkpointCtrlWrap.addEventListener('mouseleave', () => {
    if (!checkpointInfoPinned && document.activeElement !== btnCheckpointInfo) {
      setCheckpointInfoOpen(false, false);
    }
  });
  btnCheckpointInfo.addEventListener('focus', () => {
    if (!checkpointInfoPinned) setCheckpointInfoOpen(true, false);
  });
  btnCheckpointInfo.addEventListener('blur', () => {
    if (!checkpointInfoPinned) setCheckpointInfoOpen(false, false);
  });
  document.addEventListener('click', (e) => {
    if (!checkpointInfoTip.hidden && !checkpointCtrlWrap.contains(e.target as Node)) {
      setCheckpointInfoOpen(false, false);
    }
  });
  btnRestoreCheckpoint.addEventListener('click', openRestoreConfirmModal);
  btnRestoreCancel.addEventListener('click', closeRestoreConfirmModal);
  btnRestoreConfirm.addEventListener('click', restoreCheckpoint);
  restoreConfirmModal.addEventListener('click', (e) => {
    if (e.target === restoreConfirmModal) closeRestoreConfirmModal();
  });

  for (const btn of [btnCtxStyle, btnCtxSprite, btnCtxFont, btnCtxColor, btnCtxRichText]) {
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    btn.addEventListener('mouseleave', () => {
      if (!pickers.isAnyOpen()) markupEditor.setTargetHighlight(null);
    });
    btn.addEventListener('blur', () => {
      if (!pickers.isAnyOpen()) markupEditor.setTargetHighlight(null);
    });
  }

  btnCtxStyle.addEventListener('mouseenter', () => highlightContextTarget('style'));
  btnCtxStyle.addEventListener('focus', () => highlightContextTarget('style'));
  btnCtxSprite.addEventListener('mouseenter', () => highlightContextTarget('sprite'));
  btnCtxSprite.addEventListener('focus', () => highlightContextTarget('sprite'));

  btnCtxStyle.addEventListener('click', (e) => {
    e.stopPropagation();
    const req = openStylePickerRequest();
    if (req) pickers.openPicker(req);
  });

  btnCtxSprite.addEventListener('click', (e) => {
    e.stopPropagation();
    const req = openSpritePickerRequest();
    if (req) pickers.openPicker(req);
  });

  btnCtxFont.addEventListener('click', (e) => {
    e.stopPropagation();
    if (selectedStyleDef) {
      pickers.openPicker({ mode: 'font', styleDef: selectedStyleDef, anchorRect: activeTagAnchorRect() });
    }
  });

  btnCtxColor.addEventListener('click', (e) => {
    e.stopPropagation();
    if (selectedStyleDef) {
      pickers.openPicker({ mode: 'color', styleDef: selectedStyleDef, anchorRect: activeTagAnchorRect() });
    }
  });

  btnCtxRichText.addEventListener('click', (e) => {
    e.stopPropagation();
    if (activeRichTextCtx) {
      pickers.openPicker({
        mode: 'rich-text-icon',
        selectedElement,
        richText: activeRichTextCtx,
        inFileSprites: collectSpritesInDoc(workbench.getDocument()),
        anchorRect: activeTagAnchorRect(),
      });
    }
  });

  ctxEnumSelect.addEventListener('click', (e) => e.stopPropagation());
  ctxEnumSelect.addEventListener('change', () => {
    if (!activeEnumProp) return;
    const val = ctxEnumSelect.value;
    markupEditor.applySpan(activeEnumProp.valueStart, activeEnumProp.valueEnd, val, activeEnumProp.valueStart + val.length);
    showToast(`Set ${activeEnumProp.attrName}="${val}"`);
    markupEditor.focus();
  });

  window.addEventListener('resize', () => {
    syncEditorContextBar();
    pickers.handleResize();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !restoreConfirmModal.hidden) {
      closeRestoreConfirmModal();
      return;
    }
    if (e.key === 'Escape' && !checkpointInfoTip.hidden) {
      setCheckpointInfoOpen(false);
      return;
    }
    if (e.key === 'Escape' && docsModal.isOpen()) {
      docsModal.close();
      return;
    }
    if (e.key === 'Escape' && pickers.isAnyOpen()) {
      pickers.closeAll(true);
      return;
    }
    if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableEventTarget(e.target)) {
      const searchInput = resolveSlashSearchTarget<HTMLInputElement>([
        { active: docsModal.isOpen(), priority: 90, target: docsModal.getSearchInput() },
        ...(pickers.getActiveSearchInput()
          ? [{ active: true, priority: 75, target: pickers.getActiveSearchInput()! }]
          : []),
        { active: !el('left-icons').hidden, priority: 10, target: catalogBrowser.getIconSearchInput() },
        { active: !el('left-styles').hidden, priority: 10, target: catalogBrowser.getStyleSearchInput() },
      ]);
      if (searchInput) {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
      }
    }
  });

  btnOpenKit.addEventListener('click', () => void openKitPicker());
  btnOpenProto.addEventListener('click', () => void openProtoPicker());
  btnStopWatch.addEventListener('click', () => {
    disconnectProtoDir();
    showToast('Disconnected watched folder');
  });
}

async function init() {
  const hasFsApi = typeof getShowDirectoryPicker() === 'function';
  browserBanner.hidden = hasFsApi;
  btnOpenKit.disabled = !hasFsApi;
  btnOpenProto.disabled = !hasFsApi;

  const savedExample = storageAdapter.getItem(ACTIVE_EXAMPLE_KEY);
  if (savedExample && SAMPLES.some((s) => s.id === savedExample)) {
    activeExampleId = savedExample;
  }

  const initialMarkup = getExampleBuffer(activeExampleId);
  activeBlueprintFormat = detectBlueprintFormat(initialMarkup);

  docsModal = new DocsModalController({
    onVisibilityChange: () => syncEditorContextBar(),
  });

  workbench = new PreviewWorkbenchController({
    bridge: hostBridge,
    storage: storageAdapter,
    consoleModeStorageKey: CONSOLE_MODE_STORAGE_KEY,
    onProviderApplied: (manifest, active) => onProviderApplied(manifest, active),
  });

  const getPickerState = () => ({
    source: markupEditor.getValue(),
    doc: workbench.getDocument(),
    manifest: workbench.getManifest(),
    provider: workbench.getProvider(),
    selectedElement,
    selectedStyleDef,
    extraSpriteAttr: activeExtraSpriteAttr,
    richTextCtx: activeRichTextCtx,
  });

  pickers = new PickerSuiteController({
    bridge: hostBridge,
    storage: storageAdapter,
    getState: getPickerState,
    getExpandedContainerRect: () => toAnchorRect(leftEditorPanel.getBoundingClientRect())!,
    getScrollerRect: () => toAnchorRect(markupEditor.getScrollerRect()),
    getVerticalLift: () => markupEditor.getVerticalLift(),
    setVerticalLift: (offsetPx) => markupEditor.setVerticalLift(offsetPx),
    resolveAnchorRect: () => activeTagAnchorRect(),
    isOutsideClickIgnored: (target) => editorContextBar.contains(target),
    onTransientPreview: (sel, patch) => workbench.previewTransientPatch(sel, patch),
    onClearTransientPreview: (commit) => workbench.clearTransientPreview(commit),
    onOpenDocs: (entry) => docsModal.open(entry),
    onVisibilityChange: () => syncEditorContextBar(),
    onRequestEditorFocus: () => markupEditor.focus(),
  });

  catalogBrowser = new CatalogBrowserController({
    bridge: hostBridge,
    getState: getPickerState,
    onOpenDocs: (entryOrId) => docsModal.open(entryOrId),
  });

  markupEditor = new CodeEditor({
    parent: sourceEditorHost,
    lang: activeBlueprintFormat,
    initialValue: initialMarkup,
    ariaLabel: 'Menu Lua editor',
    onChange: () => {
      schedulePersistEditorBuffer();
      scheduleRenderBlueprint();
    },
    onCursorChange: () => {
      syncSelectedElementFromCursor();
    },
    onScroll: () => {
      if (scrollBarRafId) return;
      scrollBarRafId = requestAnimationFrame(() => {
        scrollBarRafId = 0;
        syncEditorContextBar();
      });
    },
    getHoverObstacleRect: () => (editorContextBar.hidden ? null : editorContextBar.getBoundingClientRect()),
    onFormat: formatMarkupEditor,
    onOpenDoc: (entry) => docsModal.open(entry),
    onStyleShortcut: () => {
      if (pickers.isStyleOpen()) {
        pickers.closeStyleMenu(true);
      } else {
        const req = openStylePickerRequest();
        if (req) pickers.openPicker(req);
      }
    },
    onSpriteShortcut: () => {
      if (pickers.isSpriteOpen()) {
        pickers.closeSpriteMenu(true);
      } else {
        const req = openSpritePickerRequest();
        if (req) pickers.openPicker(req);
      }
    },
  });

  luaEditor = new CodeEditor({
    parent: luaTestEditorHost,
    lang: 'lua',
    initialValue: '',
    ariaLabel: 'Factorio Lua test handler script',
    onChange: (value) => {
      storageAdapter.setItem(TEST_LUA_STORAGE_PREFIX + luaContextKey(), value);
      workbench.setTestLuaSource(value, true);
    },
    onFormat: formatLuaEditor,
    onOpenDoc: (entry) => docsModal.open(entry),
  });

  rebuildSourceSelect();
  setBlueprintFormat(activeBlueprintFormat, false);
  loadTestLuaForContext();
  workbench.setCheckpoint(loadCheckpoint());

  wireEvents();
  workbench.setDocument(parseBlueprintAuto(markupEditor.getValue(), activeBlueprintFormat));
  await applyProvider(new WireframeFallbackProvider());
  if (hasFsApi) void restoreSavedHandles();
}

void init();
