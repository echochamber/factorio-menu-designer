// Portable VS Code Companion Webview entrypoint wiring @factorio-menu-designer/workbench-ui over acquireVsCodeApi().
import './styles.css';
import {
  emitControlLua,
  emitDataLua,
  parseBlueprintAuto,
  validateBlueprint,
  type BlueprintDocument,
  type BlueprintFormat,
} from '@echochamber/factorio-menu-designer';
import {
  DEFAULT_TEST_LUA,
  buildPickerRequestForCursor,
  collectSpritesInDoc,
  inspectCursorContext,
  isEditableEventTarget,
  isHostToWorkbenchMessage,
  resolveSlashSearchTarget,
  type ExtraSpriteAttrAtCursor,
  type PickerSourceSnippet,
  type RichTextCursorContext,
  type SelectedElement,
  type StyleDefAtCursor,
  type TextEditSpan,
  type WorkbenchHostBridge,
} from '@factorio-menu-designer/editor-core';
import {
  CatalogBrowserController,
  DocsModalController,
  PickerSuiteController,
  PreviewWorkbenchController,
  UriBaseAssetProvider,
  WireframeFallbackProvider,
  createToastController,
  setLuaWasmUrl,
  type AssetProvider,
  type PackManifestLite,
} from '@factorio-menu-designer/workbench-ui';
import { mountCompanionShell } from './shell-html.js';
import { createVsCodeStorageAdapter, getVsCodeApi } from './vscode-api.js';

mountCompanionShell();

const vscodeApi = getVsCodeApi();
const storageAdapter = createVsCodeStorageAdapter(vscodeApi);

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const docLabelEl = el<HTMLSpanElement>('companion-doc-label');
const kitLoadedGroup = el<HTMLDivElement>('wv-kit-loaded-group');
const btnKitMenu = el<HTMLButtonElement>('btn-wv-kit-menu');
const kitLoadedLabelEl = el<HTMLSpanElement>('companion-kit-loaded-label');
const kitDropdownEl = el<HTMLDivElement>('wv-kit-dropdown');
const btnKitMenuSelect = el<HTMLButtonElement>('btn-wv-kit-menu-select');
const btnKitMenuExtract = el<HTMLButtonElement>('btn-wv-kit-menu-extract');
const kitSetupGroup = el<HTMLDivElement>('wv-kit-setup-group');
const kitStatusEl = el<HTMLSpanElement>('companion-kit-status');
const btnSelectKit = el<HTMLButtonElement>('btn-wv-select-kit');
const btnExtractKit = el<HTMLButtonElement>('btn-wv-extract-kit');
const btnDocs = el<HTMLButtonElement>('btn-wv-docs');
const btnOpenTestLua = el<HTMLButtonElement>('btn-wv-open-test-lua');
const btnDiffInEditor = el<HTMLButtonElement>('btn-wv-diff-editor');
const btnWriteMod = el<HTMLButtonElement>('btn-wv-write-mod');
const pickerBackdrop = el<HTMLDivElement>('picker-backdrop');
const pickerTabHeader = el<HTMLDivElement>('picker-tab-header');
const pickerSnippetBefore = el<HTMLDivElement>('picker-snippet-before');
const pickerSnippetBeforeLine = el<HTMLSpanElement>('picker-snippet-before-line');
const pickerSnippetBeforeCode = el<HTMLElement>('picker-snippet-before-code');
const pickerSnippetActive = el<HTMLDivElement>('picker-snippet-active');
const pickerSnippetLine = el<HTMLSpanElement>('picker-snippet-line');
const pickerSnippetCode = el<HTMLElement>('picker-snippet-code');
const pickerSnippetAfter = el<HTMLDivElement>('picker-snippet-after');
const pickerSnippetAfterLine = el<HTMLSpanElement>('picker-snippet-after-line');
const pickerSnippetAfterCode = el<HTMLElement>('picker-snippet-after-code');
const btnPickerTabClose = el<HTMLButtonElement>('btn-picker-tab-close');
const rightIconsPanel = el<HTMLDivElement>('right-icons');
const rightStylesPanel = el<HTMLDivElement>('right-styles');
const toastEl = el<HTMLDivElement>('toast');

const isPickerTabMode = document.body.dataset.wvMode === 'picker';
let pickerWasOpenedInTabMode = false;

let currentSource = '';
let currentFormat: BlueprintFormat = 'lua';
let currentCursorOffset = 0;
let currentDoc: BlueprintDocument = { styles: [], roots: [], diagnostics: [] };
let selectedElement: SelectedElement | null = null;
let selectedStyleDef: StyleDefAtCursor | null = null;
let extraSpriteAttr: ExtraSpriteAttrAtCursor | null = null;
let richTextCtx: RichTextCursorContext | null = null;

const showToast = createToastController(toastEl);

const hostBridge: WorkbenchHostBridge = {
  applyEdit(edit: TextEditSpan) {
    vscodeApi.postMessage({ type: 'editor/applyEdit', edit });
  },
  revealLine(line: number) {
    vscodeApi.postMessage({ type: 'editor/revealLine', line });
  },
  copyText(text: string, label: string) {
    vscodeApi.postMessage({ type: 'clipboard/copy', text, label });
    showToast(`Copied ${label}`);
  },
  showToast(message: string) {
    showToast(message);
    vscodeApi.postMessage({ type: 'notify/toast', message });
  },
};

function syncContextFromDoc(doc: BlueprintDocument) {
  currentDoc = doc;
  const inspected = inspectCursorContext(currentSource, currentCursorOffset, currentFormat);
  selectedElement = inspected.selectedElement;
  selectedStyleDef = inspected.selectedStyleDef;
  extraSpriteAttr = inspected.extraSpriteAttr;
  richTextCtx = inspected.richTextCtx;
}

let workbench!: PreviewWorkbenchController;
let docsModal!: DocsModalController;
let pickers!: PickerSuiteController;
let catalogBrowser!: CatalogBrowserController;

function closeKitMenu() {
  kitDropdownEl.hidden = true;
  btnKitMenu.setAttribute('aria-expanded', 'false');
}

function onProviderApplied(manifest: PackManifestLite, provider: AssetProvider) {
  const iconCount = Object.keys(manifest.icons).length;
  const styleCount = Object.keys(manifest.styles ?? {}).length;
  closeKitMenu();
  if (provider.mode === 'uri') {
    const ver = manifest.made_from?.game_version ?? 'kit';
    kitLoadedGroup.hidden = false;
    kitSetupGroup.hidden = true;
    kitLoadedLabelEl.textContent = `Factorio ${ver}`;
    btnKitMenu.title = `${provider.label} (${iconCount} icons, ${styleCount} styles) - click to switch or re-extract`;
  } else {
    kitLoadedGroup.hidden = true;
    kitSetupGroup.hidden = false;
    kitStatusEl.textContent = 'Wireframe';
    kitStatusEl.title = 'Using built-in wireframe styles (Select Kit or Extract Kit for Factorio art)';
  }
  pickers.refreshSpriteCatalog();
  catalogBrowser.populate();
}

docsModal = new DocsModalController();

workbench = new PreviewWorkbenchController({
  bridge: hostBridge,
  storage: storageAdapter,
  consoleModeStorageKey: 'fui-vscode:console-mode:v1',
  defaultConsoleMode: 'collapsed',
  onProviderApplied,
});

const getPickerState = () => ({
  source: currentSource,
  doc: currentDoc,
  manifest: workbench.getManifest(),
  provider: workbench.getProvider(),
  selectedElement,
  selectedStyleDef,
  extraSpriteAttr,
  richTextCtx,
});

pickers = new PickerSuiteController({
  bridge: hostBridge,
  storage: storageAdapter,
  getState: getPickerState,
  isOutsideClickIgnored: (target) => isPickerTabMode && (pickerTabHeader.contains(target) || target === document.body),
  onTransientPreview: (sel, patch) => {
    if (isPickerTabMode) {
      vscodeApi.postMessage({ type: 'preview/transientPatch', selection: sel, patch });
    } else {
      workbench.previewTransientPatch(sel, patch);
    }
  },
  onClearTransientPreview: (commit) => {
    if (isPickerTabMode) {
      if (!commit) {
        vscodeApi.postMessage({ type: 'preview/transientPatch', selection: null, patch: null });
      }
    } else {
      workbench.clearTransientPreview(commit);
    }
  },
  onOpenDocs: (entry) => docsModal.open(entry),
  onVisibilityChange: () => {
    const activeKind = pickers.getActivePickerKind();
    pickerBackdrop.hidden = isPickerTabMode || activeKind === null;
    vscodeApi.postMessage({ type: 'picker/visibilityChanged', kind: activeKind });
    if (isPickerTabMode && pickerWasOpenedInTabMode && activeKind === null) {
      pickerWasOpenedInTabMode = false;
      vscodeApi.postMessage({ type: 'picker/closed' });
    }
  },
});

function renderPickerSourceSnippet(snippet?: PickerSourceSnippet) {
  if (!isPickerTabMode) {
    pickerTabHeader.hidden = true;
    return;
  }
  pickerTabHeader.hidden = false;
  if (!snippet) {
    pickerSnippetBefore.hidden = true;
    pickerSnippetAfter.hidden = true;
    pickerSnippetActive.classList.remove('is-sprite');
    pickerSnippetLine.textContent = '';
    pickerSnippetCode.textContent = docLabelEl.textContent || 'Menu';
    return;
  }

  if (snippet.beforeLine) {
    pickerSnippetBefore.hidden = false;
    pickerSnippetBeforeLine.textContent = `L${snippet.beforeLine.line}`;
    pickerSnippetBeforeCode.textContent = snippet.beforeLine.text;
  } else {
    pickerSnippetBefore.hidden = true;
  }

  pickerSnippetActive.classList.toggle('is-sprite', snippet.colorKind === 'sprite');
  pickerSnippetLine.textContent = `L${snippet.line}`;
  const text = snippet.text;
  const start = snippet.highlightStartCol;
  const end = snippet.highlightEndCol;
  if (start !== undefined && end !== undefined && start >= 0 && end > start && end <= text.length) {
    const before = document.createTextNode(text.slice(0, start));
    const mark = document.createElement('mark');
    mark.className = snippet.colorKind === 'sprite' ? 'picker-snippet-mark-sprite' : 'picker-snippet-mark-style';
    mark.textContent = text.slice(start, end);
    const after = document.createTextNode(text.slice(end));
    pickerSnippetCode.replaceChildren(before, mark, after);
  } else {
    pickerSnippetCode.textContent = text;
  }

  if (snippet.afterLine) {
    pickerSnippetAfter.hidden = false;
    pickerSnippetAfterLine.textContent = `L${snippet.afterLine.line}`;
    pickerSnippetAfterCode.textContent = snippet.afterLine.text;
  } else {
    pickerSnippetAfter.hidden = true;
  }
}

btnPickerTabClose.addEventListener('click', (e) => {
  e.stopPropagation();
  pickers.closeAll();
  if (isPickerTabMode) {
    vscodeApi.postMessage({ type: 'picker/closed' });
  }
});

catalogBrowser = new CatalogBrowserController({
  bridge: hostBridge,
  getState: getPickerState,
  onOpenDocs: (entryOrId) => docsModal.open(entryOrId),
});

function setCompanionTab(tab: 'preview' | 'control' | 'data' | 'icons' | 'styles') {
  const isCatalog = tab === 'icons' || tab === 'styles';
  rightIconsPanel.hidden = tab !== 'icons';
  rightStylesPanel.hidden = tab !== 'styles';

  document.querySelectorAll<HTMLButtonElement>('[data-companion-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.companionTab === tab);
  });

  if (isCatalog) {
    document.querySelectorAll<HTMLButtonElement>('[data-right-tab]').forEach((b) => {
      b.classList.remove('active');
    });
    el('right-preview').hidden = true;
    el('right-lua').hidden = true;
  }
}

document.querySelectorAll<HTMLButtonElement>('[data-right-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    rightIconsPanel.hidden = true;
    rightStylesPanel.hidden = true;
    document.querySelectorAll<HTMLButtonElement>('[data-companion-tab]').forEach((b) => {
      b.classList.remove('active');
    });
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-companion-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.companionTab === 'styles' ? 'styles' : 'icons';
    setCompanionTab(target);
    if (target === 'styles') {
      catalogBrowser.refreshIfVisible();
    }
  });
});

btnSelectKit.addEventListener('click', () => vscodeApi.postMessage({ type: 'kit/requestSelectFolder' }));
btnExtractKit.addEventListener('click', () => vscodeApi.postMessage({ type: 'kit/requestExtract' }));
btnKitMenu.addEventListener('click', (e) => {
  e.stopPropagation();
  const nextHidden = !kitDropdownEl.hidden;
  kitDropdownEl.hidden = nextHidden;
  btnKitMenu.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
});
btnKitMenuSelect.addEventListener('click', () => {
  closeKitMenu();
  vscodeApi.postMessage({ type: 'kit/requestSelectFolder' });
});
btnKitMenuExtract.addEventListener('click', () => {
  closeKitMenu();
  vscodeApi.postMessage({ type: 'kit/requestExtract' });
});
document.addEventListener('click', (e) => {
  if (!kitDropdownEl.hidden && !kitLoadedGroup.contains(e.target as Node)) {
    closeKitMenu();
  }
});
btnDocs.addEventListener('click', () => docsModal.open(selectedElement ? selectedElement.tag : 'fui-frame'));
btnOpenTestLua.addEventListener('click', () => vscodeApi.postMessage({ type: 'test-lua/requestOpen' }));
btnDiffInEditor.addEventListener('click', () => {
  const tab = workbench.getRightTab();
  const kind = tab === 'data' ? 'data' : 'control';
  vscodeApi.postMessage({
    type: 'lua/requestDiffInEditor',
    kind,
    fnName: workbench.getLuaFnName(),
    emitFormat: workbench.getLuaEmitFormat(),
  });
});
btnWriteMod.addEventListener('click', () => {
  const tab = workbench.getRightTab();
  const kind = tab === 'data' ? 'data' : 'control';
  const fnName = workbench.getLuaFnName();
  const emitFormat = workbench.getLuaEmitFormat();
  const code = kind === 'data' ? emitDataLua(currentDoc) : emitControlLua(currentDoc, { fnName, format: emitFormat });
  vscodeApi.postMessage({
    type: 'lua/requestWriteToMod',
    kind,
    code,
    fnName,
    emitFormat,
  });
});

pickerBackdrop.addEventListener('click', (e) => {
  e.stopPropagation();
  pickers.closeAll();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !kitDropdownEl.hidden) {
    closeKitMenu();
    return;
  }
  if (e.key === 'Escape' && docsModal.isOpen()) {
    docsModal.close();
    return;
  }
  if (e.key === 'Escape' && pickers.isAnyOpen()) {
    pickers.closeAll();
    return;
  }
  if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !isEditableEventTarget(e.target)) {
    const searchInput = resolveSlashSearchTarget<HTMLInputElement>([
      { active: docsModal.isOpen(), priority: 90, target: docsModal.getSearchInput() },
      ...(pickers.getActiveSearchInput()
        ? [{ active: true, priority: 75, target: pickers.getActiveSearchInput()! }]
        : []),
      { active: !rightIconsPanel.hidden, priority: 10, target: catalogBrowser.getIconSearchInput() },
      { active: !rightStylesPanel.hidden, priority: 10, target: catalogBrowser.getStyleSearchInput() },
    ]);
    if (searchInput) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
    }
  }
});

let lastDocUri: string | undefined;
let pendingKitPromise: Promise<unknown> | null = null;
let pickerOpenSeq = 0;

function applyPickerOpen(msg: Extract<import('@factorio-menu-designer/editor-core').HostToWorkbenchMessage, { type: 'picker/open' }>) {
  if (!isPickerTabMode) {
    workbench.setRightTab('preview');
    setCompanionTab('preview');
  } else {
    pickerWasOpenedInTabMode = true;
    renderPickerSourceSnippet(msg.snippet);
  }
  const req = msg.request;
  if (req.mode === 'style') {
    selectedElement = req.selectedElement;
  } else if (req.mode === 'style-parent') {
    selectedStyleDef = req.styleDef;
  } else if (req.mode === 'sprite') {
    selectedElement = req.selectedElement;
  } else if (req.mode === 'extra-sprite') {
    selectedElement = req.selectedElement;
    extraSpriteAttr = req.extraAttr;
  } else if (req.mode === 'rich-text-icon') {
    selectedElement = req.selectedElement;
    richTextCtx = req.richText;
  } else if (req.mode === 'font' || req.mode === 'color') {
    selectedStyleDef = req.styleDef;
  }
  pickers.openPicker(req);
}

function emitDiagnosticsForCurrentDoc() {
  const diagnostics = [...currentDoc.diagnostics, ...validateBlueprint(currentDoc, workbench.getManifest())];
  vscodeApi.postMessage({
    type: 'doc/diagnostics',
    uri: lastDocUri,
    diagnostics,
  });
}

window.addEventListener('message', (event: MessageEvent<unknown>) => {
  const msg = event.data;
  if (!isHostToWorkbenchMessage(msg)) return;

  if (msg.type === 'kit/loaded') {
    if (msg.wasmUri) setLuaWasmUrl(msg.wasmUri);
    const provider: AssetProvider = msg.baseUri
      ? new UriBaseAssetProvider(msg.baseUri, msg.label, undefined, {
          kitCss: msg.inlineCss,
          manifest: msg.inlineManifest,
        })
      : new WireframeFallbackProvider();
    const p = workbench
      .applyProvider(provider)
      .catch((err: unknown) => {
        showToast((err as Error).message);
        return workbench.applyProvider(new WireframeFallbackProvider());
      })
      .finally(() => {
        if (pendingKitPromise === p) pendingKitPromise = null;
        if (lastDocUri !== undefined || currentSource.length > 0) emitDiagnosticsForCurrentDoc();
      });
    pendingKitPromise = p;
    return;
  }

  if (msg.type === 'preview/transientPatch') {
    if (msg.patch) {
      workbench.previewTransientPatch(msg.selection, msg.patch);
    } else {
      workbench.clearTransientPreview(false);
    }
    return;
  }

  if (msg.type === 'config/sync') {
    if (msg.luaEmitFormat) {
      workbench.setLuaEmitFormat(msg.luaEmitFormat);
    }
    if (msg.canSelectKitFolder !== undefined) {
      btnSelectKit.hidden = !msg.canSelectKitFolder;
      btnKitMenuSelect.hidden = !msg.canSelectKitFolder;
    }
    if (msg.canExtractKit !== undefined) {
      btnExtractKit.hidden = !msg.canExtractKit;
      btnKitMenuExtract.hidden = !msg.canExtractKit;
    }
    if (msg.extractKitLabel) {
      btnExtractKit.textContent = msg.extractKitLabel;
      btnKitMenuExtract.textContent = msg.extractKitLabel;
    }
    if (msg.canDiffInEditor !== undefined) {
      btnDiffInEditor.hidden = !msg.canDiffInEditor;
    }
    if (msg.canWriteModLua !== undefined) {
      btnWriteMod.hidden = !msg.canWriteModLua;
    }
    if (msg.writeModLuaLabel) {
      btnWriteMod.textContent = msg.writeModLuaLabel;
    }
    return;
  }

  if (msg.type === 'test-lua/sync') {
    workbench.setTestLuaSource(msg.code || DEFAULT_TEST_LUA, true);
    return;
  }

  if (msg.type === 'checkpoint/sync') {
    workbench.setCheckpoint(
      msg.source !== null
        ? {
            source: msg.source,
            format: msg.format,
            savedAt: msg.savedAt,
            label: msg.baselineLabel,
          }
        : null,
      { emptyMessage: msg.emptyMessage },
    );
    return;
  }

  if (msg.type === 'doc/sync') {
    if (msg.label) docLabelEl.textContent = msg.label;
    const uriChanged = msg.uri !== undefined && msg.uri !== lastDocUri;
    const textChanged = msg.source !== currentSource || msg.format !== currentFormat;
    if (msg.uri !== undefined) lastDocUri = msg.uri;

    const prevSelKey = selectedElement
      ? `${selectedElement.format}:${selectedElement.tag}:${selectedElement.tagStart}:${selectedElement.currentStyle ?? ''}:${selectedElement.currentSprite ?? ''}`
      : '';

    currentSource = msg.source;
    currentFormat = msg.format;
    currentCursorOffset = msg.cursorOffset ?? 0;

    if (textChanged || uriChanged) {
      const parsed = parseBlueprintAuto(currentSource, currentFormat);
      syncContextFromDoc(parsed);
      workbench.setDocument(parsed, uriChanged ? { resetDrag: true, clearState: true } : undefined);
      emitDiagnosticsForCurrentDoc();
    } else {
      syncContextFromDoc(currentDoc);
    }

    if (msg.selection !== undefined && msg.selection !== null) {
      selectedElement = msg.selection;
    }

    const nextSelKey = selectedElement
      ? `${selectedElement.format}:${selectedElement.tag}:${selectedElement.tagStart}:${selectedElement.currentStyle ?? ''}:${selectedElement.currentSprite ?? ''}`
      : '';
    if (prevSelKey !== nextSelKey || uriChanged) {
      catalogBrowser.onSelectionChanged();
      pickers.onSelectionChanged();
    }
    return;
  }

  if (msg.type === 'picker/openAtCursor') {
    const inspected = inspectCursorContext(currentSource, currentCursorOffset, currentFormat);
    const inFileSprites = collectSpritesInDoc(currentDoc);
    const req = buildPickerRequestForCursor(inspected, inFileSprites, msg.preferred ?? 'auto', null);
    if (!req) {
      showToast('Place the cursor inside a matching Factorio widget or style block first.');
      return;
    }
    const openMsg = { type: 'picker/open' as const, request: req };
    const seq = ++pickerOpenSeq;
    if (pendingKitPromise) {
      void pendingKitPromise.then(() => {
        if (seq === pickerOpenSeq) applyPickerOpen(openMsg);
      });
    } else {
      applyPickerOpen(openMsg);
    }
    return;
  }

  if (msg.type === 'picker/open') {
    const seq = ++pickerOpenSeq;
    if (pendingKitPromise) {
      void pendingKitPromise.then(() => {
        if (seq === pickerOpenSeq) applyPickerOpen(msg);
      });
    } else {
      applyPickerOpen(msg);
    }
    return;
  }

  if (msg.type === 'picker/close') {
    pickerOpenSeq++;
    pickers.closeAll();
    return;
  }

  if (msg.type === 'docs/open') {
    docsModal.open(msg.topicId);
  }
});

workbench.setTestLuaSource(DEFAULT_TEST_LUA, false);
void workbench.applyProvider(new WireframeFallbackProvider()).finally(() => {
  vscodeApi.postMessage({ type: 'workbench/ready' });
});
