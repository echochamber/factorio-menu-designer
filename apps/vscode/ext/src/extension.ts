// Extension Host entrypoint wiring native VS Code menu editing to the shared Companion and Picker Webviews.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  emitControlLua,
  emitDataLua,
  parseBlueprintAuto,
  type BlueprintFormat,
} from '@echochamber/factorio-menu-designer';
import {
  DEFAULT_TEST_LUA,
  SAMPLES,
  collectSpritesInDoc,
  type PickerOpenRequest,
  type PickerSourceSnippet,
  type TextEditSpan,
} from '@factorio-menu-designer/editor-core';
import * as vscode from 'vscode';
import {
  blueprintFilePathWithExtension,
  blueprintFormatForFile,
  findBlueprintForPreviewLua,
  inspectCursorContext,
  isBlueprintText,
  isPreviewLuaFileName,
  previewLuaPathForBlueprint,
} from './blueprint-files.js';
import { CompanionPanelManager } from './companion-panel.js';
import { readGitHeadFile, readGitHeadFileAsync, type GitHeadBaselineResult } from './git-baseline.js';
import {
  loadKitManifestOrWireframe,
  resolveKitWithManifest,
  runKitCliProcess,
  validateKitDir,
} from './kit-manager.js';
import { computeFormatConversion, computeTargetHighlightSpan } from './language-logic.js';
import { isBlueprintDocument, registerLanguageProviders } from './providers.js';
import {
  buildGeneratedLuaUri,
  FUI_GENERATED_SCHEME,
  FuiGeneratedLuaProvider,
  type GeneratedLuaQueryOpts,
} from './virtual-lua-fs.js';

export function activate(context: vscode.ExtensionContext): { getKitLabel: () => string } {
  const outputChannel = vscode.window.createOutputChannel('Factorio Menu Designer');
  const statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90);
  statusBarItem.command = 'factorioMenuDesigner.openPreview';
  context.subscriptions.push(outputChannel, statusBarItem);

  let activeBlueprintUri: vscode.Uri | null = null;
  let kitState = loadKitManifestOrWireframe(null);
  let kitLoaded = false;
  const gitBaselineCache = new Map<string, GitHeadBaselineResult>();
  const gitBaselineInflight = new Map<string, Promise<GitHeadBaselineResult>>();

  let lastSentConfigFormat: 'vanilla' | 'flib' | null = null;
  let lastSentTestLuaUri: string | null = null;
  let lastSentTestLuaCode: string | null = null;
  let lastSentCheckpointKey: string | null = null;
  const resetPanelSyncCache = () => {
    lastSentConfigFormat = null;
    lastSentTestLuaUri = null;
    lastSentTestLuaCode = null;
    lastSentCheckpointKey = null;
  };

  const getGitHeadBaselineSync = (doc: vscode.TextDocument, forceRefresh = false): GitHeadBaselineResult => {
    if (doc.uri.scheme !== 'file') {
      return {
        ok: false,
        reason: 'not-git',
        message: 'Save this file inside a Git repository to diff generated Lua against HEAD.',
      };
    }
    const key = doc.uri.fsPath;
    if (!forceRefresh) {
      const cached = gitBaselineCache.get(key);
      if (cached) return cached;
    }
    const result = readGitHeadFile(key);
    gitBaselineCache.set(key, result);
    return result;
  };

  const getGitHeadBaselineAsync = (doc: vscode.TextDocument, forceRefresh = false): Promise<GitHeadBaselineResult> => {
    if (doc.uri.scheme !== 'file') {
      return Promise.resolve({
        ok: false,
        reason: 'not-git',
        message: 'Save this file inside a Git repository to diff generated Lua against HEAD.',
      });
    }
    const key = doc.uri.fsPath;
    if (!forceRefresh) {
      const cached = gitBaselineCache.get(key);
      if (cached) return Promise.resolve(cached);
      const inflight = gitBaselineInflight.get(key);
      if (inflight) return inflight;
    }
    const promise = readGitHeadFileAsync(key)
      .then((res) => {
        gitBaselineCache.set(key, res);
        return res;
      })
      .finally(() => {
        if (gitBaselineInflight.get(key) === promise) {
          gitBaselineInflight.delete(key);
        }
      });
    gitBaselineInflight.set(key, promise);
    return promise;
  };

  const findOpenDoc = (uri: vscode.Uri): vscode.TextDocument | null =>
    vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString()) ?? null;

  const findEditorForUri = (uri: vscode.Uri): vscode.TextEditor | null => {
    const key = uri.toString();
    if (vscode.window.activeTextEditor?.document.uri.toString() === key) {
      return vscode.window.activeTextEditor;
    }
    return vscode.window.visibleTextEditors.find((e) => e.document.uri.toString() === key) ?? null;
  };

  const resolveActiveBlueprintDoc = (): { doc: vscode.TextDocument; editor: vscode.TextEditor | null } | null => {
    const curEditor = vscode.window.activeTextEditor;
    if (curEditor && isBlueprintDocument(curEditor.document)) {
      activeBlueprintUri = curEditor.document.uri;
      return { doc: curEditor.document, editor: curEditor };
    }
    if (activeBlueprintUri) {
      const openDoc = findOpenDoc(activeBlueprintUri);
      if (openDoc && isBlueprintDocument(openDoc)) {
        return { doc: openDoc, editor: findEditorForUri(activeBlueprintUri) };
      }
    }
    for (const ed of vscode.window.visibleTextEditors) {
      if (isBlueprintDocument(ed.document)) {
        activeBlueprintUri = ed.document.uri;
        return { doc: ed.document, editor: ed };
      }
    }
    return null;
  };

  const loadSiblingTestLua = (bpDoc: vscode.TextDocument): string => {
    if (bpDoc.uri.scheme === 'file') {
      const previewPath = previewLuaPathForBlueprint(bpDoc.uri.fsPath);
      if (previewPath) {
        const openPreview = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === previewPath);
        if (openPreview) return openPreview.getText();
        if (existsSync(previewPath)) {
          try {
            return readFileSync(previewPath, 'utf8');
          } catch {
            // Fall through to default script on read error.
          }
        }
      }
    }
    return DEFAULT_TEST_LUA;
  };

  const configEmitFormat = (): 'vanilla' | 'flib' => {
    const raw = vscode.workspace.getConfiguration('factorioMenuDesigner').get<string>('luaEmitFormat', 'vanilla');
    return raw === 'flib' ? 'flib' : 'vanilla';
  };

  const virtualLuaProvider = new FuiGeneratedLuaProvider(({ sourceUri: sourceUriStr, kind, fnName, emitFormat }) => {
    const doc = vscode.workspace.textDocuments.find((d) => d.uri.toString() === sourceUriStr);
    const format = emitFormat ?? configEmitFormat();
    const fn = fnName || 'build';
    if (!doc) return '-- Open the source menu file to view generated Lua.\n';
    if (kind === 'head-control' || kind === 'head-data') {
      const head = getGitHeadBaselineSync(doc, false);
      if (!head.ok) return `-- ${head.message}\n`;
      const headParsed = parseBlueprintAuto(head.source, blueprintFormatForFile(doc.fileName, head.source));
      return kind === 'head-control'
        ? emitControlLua(headParsed, { fnName: fn, format })
        : emitDataLua(headParsed);
    }
    const text = doc.getText();
    const parsed = parseBlueprintAuto(text, blueprintFormatForFile(doc.fileName, text));
    return kind === 'control' ? emitControlLua(parsed, { fnName: fn, format }) : emitDataLua(parsed);
  });
  context.subscriptions.push(
    vscode.workspace.registerTextDocumentContentProvider(FUI_GENERATED_SCHEME, virtualLuaProvider),
  );

  let panelManager!: CompanionPanelManager;
  let pickerPanelManager!: CompanionPanelManager;
  let pickerOriginColumn: vscode.ViewColumn = vscode.ViewColumn.One;
  let pickerOriginDocUri: vscode.Uri | null = null;
  let pickerOriginLine = 0;
  let pickerOriginColorKind: 'style' | 'sprite' = 'style';

  let activeFlashCleanup: (() => void) | null = null;
  const flashEditorLine = (
    editor: vscode.TextEditor,
    lineIdx: number,
    colorKind: 'style' | 'sprite' = 'style',
  ) => {
    activeFlashCleanup?.();
    const clampedLine = Math.max(0, Math.min(lineIdx, Math.max(0, editor.document.lineCount - 1)));
    const lineRange = editor.document.lineAt(clampedLine).range;
    editor.revealRange(lineRange, vscode.TextEditorRevealType.InCenterIfOutsideViewport);

    const rgb = colorKind === 'sprite' ? '127, 209, 201' : '232, 155, 45';
    const borderHex = colorKind === 'sprite' ? '#7fd1c9' : '#e89b2d';
    const stages = [
      { bg: `rgba(${rgb}, 0.28)`, border: `3px solid ${borderHex}`, ms: 320 },
      { bg: `rgba(${rgb}, 0.14)`, border: `3px solid rgba(${rgb}, 0.6)`, ms: 300 },
      { bg: `rgba(${rgb}, 0.06)`, border: `3px solid rgba(${rgb}, 0.28)`, ms: 300 },
    ];

    let currentDeco: vscode.TextEditorDecorationType | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (currentDeco) {
        currentDeco.dispose();
        currentDeco = null;
      }
      if (activeFlashCleanup === cleanup) activeFlashCleanup = null;
    };
    activeFlashCleanup = cleanup;

    const applyStage = (idx: number) => {
      if (disposed) return;
      if (currentDeco) {
        currentDeco.dispose();
        currentDeco = null;
      }
      const stage = stages[idx];
      if (!stage) {
        cleanup();
        return;
      }
      currentDeco = vscode.window.createTextEditorDecorationType({
        isWholeLine: true,
        backgroundColor: stage.bg,
        borderWidth: '0 0 0 3px',
        borderStyle: 'solid',
        borderColor: stage.border.split(' ').pop(),
        overviewRulerColor: borderHex,
      });
      editor.setDecorations(currentDeco, [lineRange]);
      timer = setTimeout(() => applyStage(idx + 1), stage.ms);
    };

    applyStage(0);
  };
  context.subscriptions.push({ dispose: () => activeFlashCleanup?.() });

  const postKitLoaded = (mgr: CompanionPanelManager, includeWasm: boolean) => {
    ensureKitLoaded();
    mgr.setKitDir(kitState.resolvedDir);
    if (!mgr.isOpen()) return;
    const baseUri = mgr.getKitBaseUri();
    mgr.post({
      type: 'kit/loaded',
      baseUri,
      label: kitState.label,
      wasmUri: includeWasm ? (mgr.getWasmUri() ?? undefined) : undefined,
      // When baseUri is present, UriBaseAssetProvider fetches kit.css and pack.json directly
      // via vscode-webview-resource without duplicating multi-MB payloads over IPC.
      inlineCss: baseUri ? undefined : kitState.kitCss,
      inlineManifest: baseUri || kitState.isWireframe ? undefined : kitState.manifest,
    });
  };

  const syncPanelKit = () => {
    postKitLoaded(panelManager, true);
    postKitLoaded(pickerPanelManager, false);
  };

  const postCheckpointForDoc = (doc: vscode.TextDocument, format: BlueprintFormat, head: GitHeadBaselineResult) => {
    const uriStr = doc.uri.toString();
    const cpKey = `${uriStr}|${head.ok ? `ok:${head.commitShort}:${head.source.length}` : `err:${head.reason}:${head.message}`}`;
    if (cpKey === lastSentCheckpointKey) return;
    lastSentCheckpointKey = cpKey;
    panelManager.post({
      type: 'checkpoint/sync',
      source: head.ok ? head.source : null,
      format: head.ok ? blueprintFormatForFile(doc.fileName, head.source) : format,
      baselineMode: 'git',
      baselineLabel: head.ok ? 'HEAD' : undefined,
      emptyMessage: head.ok ? undefined : head.message,
    });
  };

  const syncPanelDoc = (opts: { includeSidecars?: boolean } = {}) => {
    const includeSidecars = opts.includeSidecars ?? true;
    const target = resolveActiveBlueprintDoc();
    if (!target || !panelManager.isOpen()) return;
    const uriStr = target.doc.uri.toString();
    const text = target.doc.getText();
    const format = blueprintFormatForFile(target.doc.fileName, text);
    const cursorOffset = target.editor ? target.doc.offsetAt(target.editor.selection.active) : 0;
    const ctx = inspectCursorContext(text, cursorOffset, format);

    const emitFmt = configEmitFormat();
    if (emitFmt !== lastSentConfigFormat) {
      lastSentConfigFormat = emitFmt;
      panelManager.post({
        type: 'config/sync',
        luaEmitFormat: emitFmt,
      });
    }

    if (includeSidecars || lastSentTestLuaUri !== uriStr) {
      const testLuaCode = loadSiblingTestLua(target.doc);
      if (lastSentTestLuaUri !== uriStr || testLuaCode !== lastSentTestLuaCode) {
        lastSentTestLuaUri = uriStr;
        lastSentTestLuaCode = testLuaCode;
        panelManager.post({
          type: 'test-lua/sync',
          code: testLuaCode,
        });
      }

      const cachedHead = target.doc.uri.scheme === 'file' ? gitBaselineCache.get(target.doc.uri.fsPath) : undefined;
      if (cachedHead) {
        postCheckpointForDoc(target.doc, format, cachedHead);
      } else {
        const docRef = target.doc;
        void getGitHeadBaselineAsync(docRef).then((head) => {
          if (!panelManager.isOpen() || activeBlueprintUri?.toString() !== uriStr) return;
          postCheckpointForDoc(docRef, format, head);
        });
      }
    }

    panelManager.post({
      type: 'doc/sync',
      uri: uriStr,
      label: target.doc.fileName.split(/[\\/]/).pop() ?? target.doc.fileName,
      source: text,
      format,
      cursorOffset,
      selection: ctx.selectedElement,
    });
  };

  const applyEditSpanFromWebview = async (
    edit: TextEditSpan,
    refocusColumn?: vscode.ViewColumn,
    flashColorKind?: 'style' | 'sprite',
  ) => {
    const target = resolveActiveBlueprintDoc();
    if (!target) {
      void vscode.window.showWarningMessage('No active Factorio menu editor to apply edit to.');
      return;
    }
    const doc = target.doc;
    const len = doc.getText().length;
    const from = Math.max(0, Math.min(edit.from, len));
    const to = Math.max(from, Math.min(edit.to, len));
    const wsEdit = new vscode.WorkspaceEdit();
    wsEdit.replace(doc.uri, new vscode.Range(doc.positionAt(from), doc.positionAt(to)), edit.insert);
    const ok = await vscode.workspace.applyEdit(wsEdit);
    if (ok) {
      let editor = findEditorForUri(doc.uri);
      if (refocusColumn !== undefined) {
        editor = await vscode.window.showTextDocument(doc, { viewColumn: refocusColumn, preserveFocus: false });
      }
      let targetLine = doc.positionAt(from).line;
      if (editor && edit.nextCursor !== undefined) {
        const clamped = Math.max(0, Math.min(edit.nextCursor, doc.getText().length));
        const pos = doc.positionAt(clamped);
        editor.selection = new vscode.Selection(pos, pos);
        targetLine = pos.line;
      }
      if (editor && flashColorKind) {
        flashEditorLine(editor, targetLine, flashColorKind);
      }
    }
  };

  const revealLineInEditor = async (lineNum: number) => {
    const target = resolveActiveBlueprintDoc();
    if (!target) return;
    const editor = await vscode.window.showTextDocument(target.doc, {
      viewColumn: target.editor?.viewColumn ?? vscode.ViewColumn.One,
      preserveFocus: false,
    });
    const lineIdx = Math.max(0, Math.min(lineNum - 1, Math.max(0, target.doc.lineCount - 1)));
    const line = target.doc.lineAt(lineIdx);
    const pos = line.range.start.translate(0, line.firstNonWhitespaceCharacterIndex);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(line.range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  };

  const openGeneratedDiff = async (kind: 'control' | 'data', opts?: GeneratedLuaQueryOpts) => {
    const target = resolveActiveBlueprintDoc();
    if (!target) return;
    const currentUri = buildGeneratedLuaUri(kind, target.doc.uri, opts);
    const head = await getGitHeadBaselineAsync(target.doc, true);
    if (head.ok) {
      const headUri = buildGeneratedLuaUri(
        kind === 'control' ? 'head-control' : 'head-data',
        target.doc.uri,
        opts,
      );
      await vscode.commands.executeCommand(
        'vscode.diff',
        headUri,
        currentUri,
        `${kind}.lua (HEAD ${head.commitShort} <-> Working)`,
      );
      return;
    }
    const luaDoc = await vscode.workspace.openTextDocument(currentUri);
    await vscode.window.showTextDocument(luaDoc, { viewColumn: vscode.ViewColumn.Beside, preview: true });
    void vscode.window.setStatusBarMessage(
      `Opened generated ${kind}.lua (${head.message})`,
      3500,
    );
  };

  const openTestLuaCmd = async () => {
    const target = resolveActiveBlueprintDoc();
    if (!target) return;
    if (target.doc.uri.scheme !== 'file') {
      void vscode.window.showInformationMessage('Save the menu file first to pair a sibling *.preview.lua.');
      return;
    }
    const previewPath = previewLuaPathForBlueprint(target.doc.uri.fsPath);
    if (!previewPath) return;
    if (!existsSync(previewPath)) {
      mkdirSync(dirname(previewPath), { recursive: true });
      writeFileSync(previewPath, DEFAULT_TEST_LUA, 'utf8');
    }
    const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(previewPath));
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.Beside, preview: false });
  };

  panelManager = new CompanionPanelManager(context.extensionUri, context.globalStorageUri, {
    onReady: () => {
      resetPanelSyncCache();
      syncPanelKit();
      syncPanelDoc({ includeSidecars: true });
    },
    onDidDispose: () => {
      resetPanelSyncCache();
    },
    onMessage: (msg) => {
      if (msg.type === 'editor/applyEdit') {
        void applyEditSpanFromWebview(msg.edit);
      } else if (msg.type === 'editor/revealLine') {
        void revealLineInEditor(msg.line);
      } else if (msg.type === 'kit/requestExtract') {
        void vscode.commands.executeCommand('factorioMenuDesigner.extractKit');
      } else if (msg.type === 'kit/requestSelectFolder') {
        void vscode.commands.executeCommand('factorioMenuDesigner.selectKitFolder');
      } else if (msg.type === 'test-lua/requestOpen') {
        void openTestLuaCmd();
      } else if (msg.type === 'lua/requestDiffInEditor') {
        void openGeneratedDiff(msg.kind, { fnName: msg.fnName, emitFormat: msg.emitFormat });
      } else if (msg.type === 'clipboard/copy') {
        void vscode.env.clipboard.writeText(msg.text).then(() => {
          void vscode.window.setStatusBarMessage(`Copied ${msg.label}`, 1800);
        });
      } else if (msg.type === 'notify/toast') {
        void vscode.window.setStatusBarMessage(msg.message, 2000);
      }
    },
  });
  const closePickerPanel = async (refocusEditor = true) => {
    panelManager.post({ type: 'preview/transientPatch', selection: null, patch: null });
    pickerPanelManager.dispose();
    if (refocusEditor && pickerOriginDocUri) {
      const doc = findOpenDoc(pickerOriginDocUri);
      if (doc) {
        const editor = await vscode.window.showTextDocument(doc, {
          viewColumn: pickerOriginColumn,
          preserveFocus: false,
        });
        flashEditorLine(editor, pickerOriginLine, pickerOriginColorKind);
      }
    }
  };

  pickerPanelManager = new CompanionPanelManager(
    context.extensionUri,
    context.globalStorageUri,
    {
      onReady: () => {
        postKitLoaded(pickerPanelManager, false);
      },
      onMessage: (msg) => {
        if (msg.type === 'preview/transientPatch') {
          panelManager.post({
            type: 'preview/transientPatch',
            selection: msg.selection,
            patch: msg.patch,
          });
        } else if (msg.type === 'editor/applyEdit') {
          const col = pickerOriginColumn;
          const colorKind = pickerOriginColorKind;
          panelManager.post({ type: 'preview/transientPatch', selection: null, patch: null });
          pickerPanelManager.dispose();
          void applyEditSpanFromWebview(msg.edit, col, colorKind);
        } else if (msg.type === 'picker/closed') {
          void closePickerPanel(true);
        } else if (msg.type === 'clipboard/copy') {
          void vscode.env.clipboard.writeText(msg.text).then(() => {
            void vscode.window.setStatusBarMessage(`Copied ${msg.label}`, 1800);
          });
        } else if (msg.type === 'notify/toast') {
          void vscode.window.setStatusBarMessage(msg.message, 2000);
        }
      },
      onDidDispose: () => {
        panelManager.post({ type: 'preview/transientPatch', selection: null, patch: null });
      },
      onDidChangeViewState: (visible) => {
        if (!visible) {
          panelManager.post({ type: 'preview/transientPatch', selection: null, patch: null });
        }
      },
    },
    {
      mode: 'picker',
      viewType: 'factorioMenuDesigner.picker',
      title: 'Factorio Picker',
    },
  );
  context.subscriptions.push(panelManager, pickerPanelManager);

  const providers = registerLanguageProviders(context, {
    getManifest: () => {
      ensureKitLoaded();
      return kitState.manifest;
    },
    getKitLabel: () => kitState.label,
  });

  const reloadKitFromConfig = () => {
    kitLoaded = true;
    const cfg = vscode.workspace.getConfiguration('factorioMenuDesigner');
    const configuredPath = cfg.get<string>('kitPath', '');
    const workspaceRoots = (vscode.workspace.workspaceFolders ?? []).map((f) => f.uri.fsPath);
    const resolved = resolveKitWithManifest({
      configuredPath,
      workspaceRoots,
      globalStorageDir: context.globalStorageUri.fsPath,
    });
    kitState = loadKitManifestOrWireframe(resolved?.dir ?? null, resolved?.manifest);
    updateEditorUiState();
    providers.refreshAllOpenDiagnostics();
    providers.refreshCodeLenses();
    syncPanelKit();
  };

  const ensureKitLoaded = () => {
    if (!kitLoaded) reloadKitFromConfig();
  };

  const updateEditorUiState = () => {
    const cur = vscode.window.activeTextEditor;
    const isBp = Boolean(cur && isBlueprintDocument(cur.document));
    if (isBp && cur) {
      activeBlueprintUri = cur.document.uri;
      if (!kitLoaded) {
        reloadKitFromConfig();
        return;
      }
    }
    void vscode.commands.executeCommand('setContext', 'factorioMenuDesigner.isBlueprintEditor', isBp);

    if (isBp || panelManager.isOpen() || activeBlueprintUri) {
      statusBarItem.text = `$(layout) FUI: ${kitState.label}`;
      statusBarItem.tooltip = `Factorio Menu Designer (${kitState.label}). Click to open Live Preview.`;
      statusBarItem.show();
    } else {
      statusBarItem.hide();
    }
  };

  const openPickerForActiveCursor = (
    requestedKind: 'style' | 'sprite' | 'font' | 'color' | 'rich-text-icon',
  ) => {
    const target = resolveActiveBlueprintDoc();
    if (!target || !target.editor) {
      void vscode.window.showInformationMessage('Place cursor inside a Factorio UI element first.');
      return;
    }
    const text = target.doc.getText();
    const format = blueprintFormatForFile(target.doc.fileName, text);
    const offset = target.doc.offsetAt(target.editor.selection.active);
    const ctx = inspectCursorContext(text, offset, format);
    const parsed = parseBlueprintAuto(text, format);
    const inFileSprites = collectSpritesInDoc(parsed);

    let req: PickerOpenRequest | null = null;
    if (requestedKind === 'style') {
      if (ctx.selectedElement) {
        req = { mode: 'style', selectedElement: ctx.selectedElement, anchorRect: null };
      } else if (ctx.selectedStyleDef?.styleType) {
        req = { mode: 'style-parent', styleDef: ctx.selectedStyleDef, anchorRect: null };
      }
    } else if (requestedKind === 'sprite') {
      if (ctx.extraSpriteAttr) {
        req = {
          mode: 'extra-sprite',
          selectedElement: ctx.selectedElement,
          extraAttr: ctx.extraSpriteAttr,
          inFileSprites,
          anchorRect: null,
        };
      } else if (ctx.selectedElement?.supportsSprite) {
        req = {
          mode: 'sprite',
          selectedElement: ctx.selectedElement,
          inFileSprites,
          anchorRect: null,
        };
      } else if (ctx.richTextCtx) {
        req = {
          mode: 'rich-text-icon',
          selectedElement: ctx.selectedElement,
          richText: ctx.richTextCtx,
          inFileSprites,
          anchorRect: null,
        };
      }
    } else if (requestedKind === 'rich-text-icon') {
      if (ctx.richTextCtx) {
        req = {
          mode: 'rich-text-icon',
          selectedElement: ctx.selectedElement,
          richText: ctx.richTextCtx,
          inFileSprites,
          anchorRect: null,
        };
      }
    } else if (requestedKind === 'font' && ctx.selectedStyleDef) {
      req = { mode: 'font', styleDef: ctx.selectedStyleDef, anchorRect: null };
    } else if (requestedKind === 'color' && ctx.selectedStyleDef) {
      req = { mode: 'color', styleDef: ctx.selectedStyleDef, anchorRect: null };
    }

    if (!req) {
      void vscode.window.showInformationMessage('Cursor is not inside a matching Factorio widget or <fui-style>.');
      return;
    }

    pickerOriginColumn = target.editor.viewColumn ?? vscode.ViewColumn.One;
    pickerOriginDocUri = target.doc.uri;

    const cursorPos = target.editor.selection.active;
    pickerOriginLine = cursorPos.line;
    const rawCur = target.doc.lineAt(cursorPos.line).text;
    const rawPrev = cursorPos.line > 0 ? target.doc.lineAt(cursorPos.line - 1).text : null;
    const rawNext = cursorPos.line + 1 < target.doc.lineCount ? target.doc.lineAt(cursorPos.line + 1).text : null;

    const nonEmptyIndents = [rawPrev, rawCur, rawNext]
      .filter((s): s is string => s !== null && s.trim().length > 0)
      .map((s) => s.length - s.trimStart().length);
    const sharedIndent = nonEmptyIndents.length > 0 ? Math.min(...nonEmptyIndents) : 0;

    const curText = rawCur.slice(Math.min(sharedIndent, rawCur.length)).trimEnd();
    const hlKind: 'style' | 'sprite' | 'font' | 'color' =
      requestedKind === 'rich-text-icon' ? 'sprite' : requestedKind;
    const hlSpan = computeTargetHighlightSpan(text, offset, format, hlKind);
    let highlightStartCol: number | undefined;
    let highlightEndCol: number | undefined;
    if (hlSpan && hlSpan.from < hlSpan.to) {
      const fromPos = target.doc.positionAt(hlSpan.from);
      const toPos = target.doc.positionAt(hlSpan.to);
      if (fromPos.line === cursorPos.line && toPos.line === cursorPos.line) {
        highlightStartCol = Math.max(0, fromPos.character - sharedIndent);
        highlightEndCol = Math.min(curText.length, Math.max(highlightStartCol, toPos.character - sharedIndent));
      }
    }
    const colorKind = hlSpan?.colorKind ?? (hlKind === 'sprite' ? 'sprite' : 'style');
    pickerOriginColorKind = colorKind;
    const snippet: PickerSourceSnippet = {
      line: cursorPos.line + 1,
      text: curText,
      beforeLine:
        rawPrev !== null
          ? { line: cursorPos.line, text: rawPrev.slice(Math.min(sharedIndent, rawPrev.length)).trimEnd() }
          : undefined,
      afterLine:
        rawNext !== null
          ? { line: cursorPos.line + 2, text: rawNext.slice(Math.min(sharedIndent, rawNext.length)).trimEnd() }
          : undefined,
      highlightStartCol,
      highlightEndCol,
      colorKind,
    };

    const pickerTitle =
      requestedKind === 'style'
        ? 'Style Selector'
        : requestedKind === 'font'
          ? 'Font Selector'
          : requestedKind === 'color'
            ? 'Color Selector'
            : 'Sprite Selector';

    if (!panelManager.isOpen()) {
      panelManager.show(true, vscode.ViewColumn.Beside);
      syncPanelDoc();
    }

    ensureKitLoaded();
    pickerPanelManager.setKitDir(kitState.resolvedDir);
    pickerPanelManager.show(false, pickerOriginColumn);
    pickerPanelManager.setTitle(pickerTitle);
    pickerPanelManager.post({
      type: 'doc/sync',
      uri: target.doc.uri.toString(),
      label: target.doc.fileName.split(/[\\/]/).pop() ?? target.doc.fileName,
      source: text,
      format,
      cursorOffset: offset,
      selection: ctx.selectedElement,
    });
    pickerPanelManager.post({ type: 'picker/open', request: req, snippet });
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('factorioMenuDesigner.openPreview', () => {
      ensureKitLoaded();
      panelManager.show(true);
      syncPanelDoc();
      updateEditorUiState();
    }),
    vscode.commands.registerCommand('factorioMenuDesigner.pickStyle', () => openPickerForActiveCursor('style')),
    vscode.commands.registerCommand('factorioMenuDesigner.pickSprite', () => openPickerForActiveCursor('sprite')),
    vscode.commands.registerCommand('factorioMenuDesigner.pickFont', () => openPickerForActiveCursor('font')),
    vscode.commands.registerCommand('factorioMenuDesigner.pickColor', () => openPickerForActiveCursor('color')),
    vscode.commands.registerCommand('factorioMenuDesigner.insertRichTextIcon', () =>
      openPickerForActiveCursor('rich-text-icon'),
    ),
    vscode.commands.registerCommand('factorioMenuDesigner.diffControlLua', () => void openGeneratedDiff('control')),
    vscode.commands.registerCommand('factorioMenuDesigner.diffDataLua', () => void openGeneratedDiff('data')),
    vscode.commands.registerCommand('factorioMenuDesigner.openTestLua', () => void openTestLuaCmd()),
    vscode.commands.registerCommand('factorioMenuDesigner.openDocs', (topicId?: string) => {
      panelManager.show(false);
      syncPanelDoc();
      panelManager.post({ type: 'docs/open', topicId });
    }),
    vscode.commands.registerCommand('factorioMenuDesigner.convertFormat', async (targetFmt?: BlueprintFormat) => {
      const target = resolveActiveBlueprintDoc();
      if (!target) return;
      const text = target.doc.getText();
      const fromFormat = blueprintFormatForFile(target.doc.fileName, text);
      let nextFormat = targetFmt;
      if (!nextFormat) {
        const choices: Array<{ label: string; format: BlueprintFormat }> = (['html', 'yaml', 'lua'] as BlueprintFormat[])
          .filter((f) => f !== fromFormat)
          .map((f) => ({ label: `Convert ${fromFormat.toUpperCase()} -> ${f.toUpperCase()}`, format: f }));
        const picked = await vscode.window.showQuickPick(choices, { placeHolder: 'Choose target syntax' });
        if (!picked) return;
        nextFormat = picked.format;
      }
      const res = computeFormatConversion(text, fromFormat, nextFormat);
      if (!res.ok) {
        void vscode.window.showErrorMessage(res.error);
        return;
      }
      const originColumn = target.editor?.viewColumn ?? vscode.ViewColumn.One;
      const oldUri = target.doc.uri;
      const fullRange = new vscode.Range(target.doc.positionAt(0), target.doc.positionAt(text.length));

      if (oldUri.scheme === 'file') {
        const nextPath = blueprintFilePathWithExtension(oldUri.fsPath, nextFormat);
        const nextUri = vscode.Uri.file(nextPath);
        const willRename = nextPath !== oldUri.fsPath;
        if (willRename && existsSync(nextPath)) {
          void vscode.window.showErrorMessage(
            `Cannot convert: "${nextPath.split(/[\\/]/).pop()}" already exists.`,
          );
          return;
        }
        const wsEdit = new vscode.WorkspaceEdit();
        wsEdit.replace(oldUri, fullRange, res.text);
        if (willRename) {
          wsEdit.renameFile(oldUri, nextUri, { overwrite: false });
        }
        const ok = await vscode.workspace.applyEdit(wsEdit);
        if (!ok) {
          void vscode.window.showErrorMessage('Failed to apply format conversion.');
          return;
        }
        if (willRename) {
          gitBaselineCache.delete(oldUri.fsPath);
          gitBaselineCache.delete(nextUri.fsPath);
          activeBlueprintUri = nextUri;
          const renamedDoc = await vscode.workspace.openTextDocument(nextUri);
          await vscode.window.showTextDocument(renamedDoc, { viewColumn: originColumn, preview: false });
          providers.refreshDiagnostics(renamedDoc);
        }
        syncPanelDoc();
        void vscode.window.setStatusBarMessage(
          `Converted to ${nextFormat.toUpperCase()} (${nextPath.split(/[\\/]/).pop()})`,
          2500,
        );
        return;
      }

      const wsEdit = new vscode.WorkspaceEdit();
      wsEdit.replace(oldUri, fullRange, res.text);
      const ok = await vscode.workspace.applyEdit(wsEdit);
      if (ok) {
        const nextLang = nextFormat === 'yaml' ? 'yaml' : nextFormat === 'lua' ? 'lua' : 'html';
        const updatedDoc = await vscode.languages.setTextDocumentLanguage(target.doc, nextLang);
        providers.refreshDiagnostics(updatedDoc);
        syncPanelDoc();
        void vscode.window.setStatusBarMessage(`Converted buffer to ${nextFormat.toUpperCase()}`, 2500);
      }
    }),
    vscode.commands.registerCommand('factorioMenuDesigner.selectKitFolder', async () => {
      const picked = await vscode.window.showOpenDialog({
        canSelectFolders: true,
        canSelectFiles: false,
        canSelectMany: false,
        openLabel: 'Select Extracted Factorio Kit Folder',
      });
      if (!picked?.length) return;
      const folder = picked[0]!.fsPath;
      const check = validateKitDir(folder);
      if (!check.ok) {
        void vscode.window.showErrorMessage(check.error);
        return;
      }
      const targetScope = vscode.workspace.workspaceFolders?.length
        ? vscode.ConfigurationTarget.Workspace
        : vscode.ConfigurationTarget.Global;
      await vscode.workspace.getConfiguration('factorioMenuDesigner').update('kitPath', folder, targetScope);
      reloadKitFromConfig();
      void vscode.window.showInformationMessage(`Loaded ${kitState.label} from ${folder}`);
    }),
    vscode.commands.registerCommand('factorioMenuDesigner.extractKit', async () => {
      const storageRoot = context.globalStorageUri.fsPath;
      const outDir = join(storageRoot, 'kit');
      const cacheDir = join(storageRoot, 'kit-cache');
      const kitCliPath = vscode.Uri.joinPath(context.extensionUri, 'dist/kit-cli/bin.js').fsPath;
      const cfg = vscode.workspace.getConfiguration('factorioMenuDesigner');
      const factorioPath = cfg.get<string>('factorioPath', '').trim() || undefined;

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'Factorio Menu Designer: Extracting local Factorio assets...',
          cancellable: true,
        },
        async (progress, token) => {
          outputChannel.show(true);
          outputChannel.appendLine(`[extract] Running ${kitCliPath} -> ${outDir}`);
          const controller = new AbortController();
          const cancelSub = token.onCancellationRequested(() => controller.abort());
          try {
            const result = await runKitCliProcess({
              kitCliPath,
              outDir,
              cacheDir,
              factorioPath,
              onLog: (line) => {
                outputChannel.appendLine(line);
                progress.report({ message: line.slice(0, 80) });
              },
              signal: controller.signal,
            });
            if (!result.ok) {
              void vscode.window.showErrorMessage(`Kit extraction failed: ${result.error}`);
              return;
            }
            const targetScope = vscode.workspace.workspaceFolders?.length
              ? vscode.ConfigurationTarget.Workspace
              : vscode.ConfigurationTarget.Global;
            await cfg.update('kitPath', outDir, targetScope);
            reloadKitFromConfig();
            void vscode.window.showInformationMessage(`Extracted Factorio UI kit (${kitState.label}) to ${outDir}`);
          } finally {
            cancelSub.dispose();
          }
        },
      );
    }),
    vscode.commands.registerCommand('factorioMenuDesigner.newBlueprint', async () => {
      const formatPick = await vscode.window.showQuickPick(
        [
          { label: 'Lua DSL (.fui.lua)', description: 'Default', format: 'lua' as BlueprintFormat, language: 'lua', comment: '-- @fui-menu' },
          { label: 'HTML (.fui.html)', format: 'html' as BlueprintFormat, language: 'html', comment: '<!-- @fui-menu -->' },
          { label: 'YAML (.fui.yaml)', format: 'yaml' as BlueprintFormat, language: 'yaml', comment: '# @fui-menu' },
        ],
        { placeHolder: 'Select menu syntax' },
      );
      if (!formatPick) return;

      const sampleItems = SAMPLES.map((s) => ({ label: s.label, source: s.source }));
      const samplePick = await vscode.window.showQuickPick(sampleItems, {
        placeHolder: 'Choose starter template',
      });
      if (!samplePick) return;

      const converted = computeFormatConversion(samplePick.source, 'lua', formatPick.format);
      const body = converted.ok ? converted.text : samplePick.source;
      const content = `${formatPick.comment}\n${body}`;
      const doc = await vscode.workspace.openTextDocument({ language: formatPick.language, content });
      await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
      panelManager.show(true);
      syncPanelDoc();
    }),
  );

  let selectionSyncTimer: ReturnType<typeof setTimeout> | undefined;
  let docChangeTimer: ReturnType<typeof setTimeout> | undefined;
  let gitRefreshTimer: ReturnType<typeof setTimeout> | undefined;
  context.subscriptions.push({
    dispose: () => {
      clearTimeout(selectionSyncTimer);
      clearTimeout(docChangeTimer);
      clearTimeout(gitRefreshTimer);
    },
  });

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor(() => {
      updateEditorUiState();
      syncPanelDoc({ includeSidecars: true });
    }),
    vscode.window.onDidChangeTextEditorSelection((ev) => {
      if (!panelManager.isOpen() || !isBlueprintDocument(ev.textEditor.document)) return;
      clearTimeout(selectionSyncTimer);
      selectionSyncTimer = setTimeout(() => {
        syncPanelDoc({ includeSidecars: false });
      }, 50);
    }),
    vscode.workspace.onDidOpenTextDocument((doc) => {
      providers.refreshDiagnostics(doc);
      updateEditorUiState();
      syncPanelDoc({ includeSidecars: true });
    }),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (doc.uri.scheme === 'file') {
        gitBaselineCache.delete(doc.uri.fsPath);
        lastSentCheckpointKey = null;
        virtualLuaProvider.notifyChangedForSource(doc.uri.toString());
        syncPanelDoc({ includeSidecars: true });
      }
    }),
    vscode.workspace.onDidChangeTextDocument((ev) => {
      const doc = ev.document;
      if (isBlueprintDocument(doc)) {
        clearTimeout(docChangeTimer);
        docChangeTimer = setTimeout(() => {
          providers.refreshDiagnostics(doc);
          virtualLuaProvider.notifyChangedForSource(doc.uri.toString());
          syncPanelDoc({ includeSidecars: false });
        }, 120);
      } else if (doc.uri.scheme === 'file' && isPreviewLuaFileName(doc.uri.fsPath)) {
        const bpPath = findBlueprintForPreviewLua(doc.uri.fsPath, existsSync);
        if (bpPath && activeBlueprintUri?.fsPath === bpPath) {
          const code = doc.getText();
          lastSentTestLuaCode = code;
          panelManager.post({ type: 'test-lua/sync', code });
        }
      }
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => {
      if (activeBlueprintUri?.toString() === doc.uri.toString()) {
        activeBlueprintUri = null;
        updateEditorUiState();
      }
    }),
    vscode.workspace.onDidChangeConfiguration((ev) => {
      if (ev.affectsConfiguration('factorioMenuDesigner')) {
        reloadKitFromConfig();
        virtualLuaProvider.notifyAllChanged();
        syncPanelDoc({ includeSidecars: true });
      }
    }),
  );

  const previewWatcher = vscode.workspace.createFileSystemWatcher('**/*.preview.lua');
  const syncSiblingPreviewFile = (uri: vscode.Uri) => {
    const bpPath = findBlueprintForPreviewLua(uri.fsPath, existsSync);
    if (bpPath && activeBlueprintUri?.fsPath === bpPath) {
      const target = resolveActiveBlueprintDoc();
      if (target) {
        const code = loadSiblingTestLua(target.doc);
        lastSentTestLuaUri = target.doc.uri.toString();
        lastSentTestLuaCode = code;
        panelManager.post({ type: 'test-lua/sync', code });
      }
    }
  };
  previewWatcher.onDidChange(syncSiblingPreviewFile);
  previewWatcher.onDidCreate(syncSiblingPreviewFile);
  context.subscriptions.push(previewWatcher);

  const gitWatcher = vscode.workspace.createFileSystemWatcher('**/.git/HEAD');
  const refreshGitHeadBaselines = () => {
    clearTimeout(gitRefreshTimer);
    gitRefreshTimer = setTimeout(() => {
      gitBaselineCache.clear();
      lastSentCheckpointKey = null;
      virtualLuaProvider.notifyAllChanged();
      syncPanelDoc({ includeSidecars: true });
    }, 300);
  };
  gitWatcher.onDidChange(refreshGitHeadBaselines);
  gitWatcher.onDidCreate(refreshGitHeadBaselines);
  context.subscriptions.push(gitWatcher);

  if (vscode.workspace.textDocuments.some(isBlueprintDocument)) {
    reloadKitFromConfig();
  } else {
    updateEditorUiState();
  }
  return {
    getKitLabel: () => kitState.label,
  };
}

export function deactivate(): void {}
