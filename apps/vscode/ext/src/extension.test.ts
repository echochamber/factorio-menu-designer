import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SAMPLES } from '@factorio-menu-designer/editor-core';
import {
  blueprintFilePathWithExtension,
  blueprintFormatForFile,
  findBlueprintForPreviewLua,
  isBlueprintFileName,
  isBlueprintText,
  previewLuaPathForBlueprint,
} from './blueprint-files.js';
import { readGitHeadFile } from './git-baseline.js';
import {
  WIREFRAME_CATALOG,
  loadKitManifestOrWireframe,
  resolveKitDir,
  validateKitDir,
} from './kit-manager.js';
import {
  computeCompletions,
  computeDiagnostics,
  computeFormatConversion,
  computeFormattedDocument,
  computeHoverContent,
  computeQuickActions,
  computeTargetHighlightSpan,
} from './language-logic.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const APP_ROOT = resolve(HERE, '../..');

describe('VS Code blueprint recognition and sibling *.preview.lua pairing', () => {
  it('recognizes *.fui.* extensions and @fui-blueprint headers while ignoring *.preview.lua', () => {
    expect(isBlueprintFileName('/mod/ui/trade.fui.html')).toBe(true);
    expect(isBlueprintFileName('/mod/ui/trade.fui.yaml')).toBe(true);
    expect(isBlueprintFileName('/mod/ui/trade.fui.yml')).toBe(true);
    expect(isBlueprintFileName('/mod/ui/trade.fui.lua')).toBe(true);
    expect(isBlueprintFileName('/mod/ui/trade.html')).toBe(false);
    expect(isBlueprintFileName('/mod/ui/trade.preview.lua')).toBe(false);

    expect(isBlueprintText('/mod/ui/plain.lua', '-- @fui-menu\nreturn { type = "frame" }')).toBe(true);
    expect(isBlueprintText('/mod/ui/plain.lua', '-- @fui-blueprint\nreturn { type = "frame" }')).toBe(true);
    expect(isBlueprintText('/mod/ui/plain.lua', 'local x = 1\nreturn x')).toBe(false);
    expect(isBlueprintText('/mod/ui/trade.preview.lua', '-- @fui-blueprint\nscript.on_event(...)')).toBe(false);
    expect(isBlueprintText('/mod/ui/trade.fui.yaml', 'type: frame')).toBe(true);

    expect(blueprintFormatForFile('a.fui.yaml')).toBe('yaml');
    expect(blueprintFormatForFile('a.fui.yml')).toBe('yaml');
    expect(blueprintFormatForFile('a.fui.lua')).toBe('lua');
    expect(blueprintFormatForFile('a.fui.html')).toBe('html');

    expect(previewLuaPathForBlueprint('/mod/ui/trade.fui.html')).toBe('/mod/ui/trade.preview.lua');
    expect(previewLuaPathForBlueprint('/mod/ui/trade.preview.lua')).toBeNull();
    expect(blueprintFilePathWithExtension('/mod/ui/trade.fui.html', 'yaml')).toBe('/mod/ui/trade.fui.yaml');

    const existing = new Set(['/mod/ui/trade.fui.yaml']);
    expect(findBlueprintForPreviewLua('/mod/ui/trade.preview.lua', (p) => existing.has(p))).toBe('/mod/ui/trade.fui.yaml');
  });
});

describe('VS Code Extension Host language intelligence', () => {
  it('validates starter samples cleanly and flags unknown sprites, incompatible styles, and parse errors', () => {
    for (const sample of SAMPLES) {
      const { doc, diagnostics } = computeDiagnostics(sample.source, 'html', WIREFRAME_CATALOG);
      expect(doc.diagnostics).toEqual([]);
      expect(diagnostics).toEqual([]);
    }

    const bad = '<fui-frame caption="Test"><fui-button style="frame">Go</fui-button><fui-sprite sprite="item/missing" /></fui-frame>';
    const { diagnostics } = computeDiagnostics(bad, 'html', WIREFRAME_CATALOG);
    expect(diagnostics.some((d) => d.message.includes('Style "frame" has type "frame_style"'))).toBe(true);
    expect(diagnostics.some((d) => d.message.includes('Sprite "item/missing"'))).toBe(true);
  });

  it('provides Factorio hover docs, context-aware completions, quick actions, formatting, conversion, and highlight spans', () => {
    const src = [
      '<fui-frame caption="Hub" direction="horizontal">',
      '  <fui-button style="confirm_button" caption="Go [img=item/iron-plate]" />',
      '  <fui-sprite-button sprite="item/iron-plate" />',
      '</fui-frame>',
    ].join('\n');

    expect(computeHoverContent(src, src.indexOf('fui-frame') + 2)?.id).toBe('fui-frame');
    expect(computeHoverContent(src, src.indexOf('fui-button') + 2)?.id).toBe('fui-button');
    expect(computeHoverContent(src, src.indexOf('direction') + 2)?.id).toBe('fui-flow');

    const styleOffset = src.indexOf('confirm_button') + 4;
    const styleComp = computeCompletions(src, styleOffset, 'html', WIREFRAME_CATALOG);
    expect(styleComp.some((c) => c.label === 'confirm_button')).toBe(true);
    expect(styleComp.some((c) => c.label === 'red_button')).toBe(true);
    expect(styleComp.some((c) => c.label === 'inside_shallow_frame')).toBe(false);

    const spriteAttrOffset = src.indexOf('sprite="item/iron-plate"') + 'sprite="item/'.length;
    const spriteComp = computeCompletions(src, spriteAttrOffset, 'html', WIREFRAME_CATALOG);
    const ironItem = spriteComp.find((c) => c.label === 'item/iron-plate');
    expect(ironItem).toBeDefined();
    expect(ironItem?.filterText).toContain('i/iron-plate');

    const richOffset = src.indexOf('[img=item/') + '[img=item/'.length;
    const richComp = computeCompletions(src, richOffset, 'html', WIREFRAME_CATALOG);
    expect(richComp.some((c) => c.label === 'item/iron-plate')).toBe(true);

    const actionsBtn = computeQuickActions(src, styleOffset, 'html');
    expect(actionsBtn.some((a) => a.kind === 'command' && a.command === 'factorioMenuDesigner.pickStyle')).toBe(true);
    expect(actionsBtn.some((a) => a.kind === 'convert' && a.toFormat === 'yaml' && a.title === 'Convert to YAML')).toBe(true);

    const actionsDir = computeQuickActions(src, src.indexOf('horizontal') + 2, 'html');
    expect(actionsDir.some((a) => a.kind === 'edit' && a.edit.insert === 'vertical')).toBe(true);

    const hlStyle = computeTargetHighlightSpan(src, styleOffset, 'html', 'style');
    expect(hlStyle && src.slice(hlStyle.from, hlStyle.to)).toBe('confirm_button');
    expect(hlStyle?.colorKind).toBe('style');

    const hlSprite = computeTargetHighlightSpan(src, spriteAttrOffset, 'html', 'sprite');
    expect(hlSprite && src.slice(hlSprite.from, hlSprite.to)).toBe('item/iron-plate');
    expect(hlSprite?.colorKind).toBe('sprite');

    const formatted = computeFormattedDocument('<fui-frame   direction="vertical"><fui-label>Hi</fui-label></fui-frame>', 'html');
    expect(formatted.ok).toBe(true);

    const yamlConv = computeFormatConversion(src, 'html', 'yaml');
    expect(yamlConv.ok).toBe(true);
    if (yamlConv.ok) {
      expect(yamlConv.text).toContain('type: frame');
    }
  });
});

describe('Kit folder resolution and built VS Code distributables', () => {
  it('validates pack.json/kit.css and resolves workspace vs configured vs globalStorage kit folders', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'fui-vsc-kit-'));
    try {
      const wsDir = join(tmp, 'workspace');
      const wsKit = join(wsDir, 'factorio-ui-kit');
      const cfgKit = join(tmp, 'custom-kit');
      mkdirSync(wsKit, { recursive: true });
      mkdirSync(cfgKit, { recursive: true });

      expect(validateKitDir(wsKit).ok).toBe(false);

      const writeKit = (dir: string, version: string) => {
        writeFileSync(dir + '/kit.css', '.frame{}', 'utf8');
        writeFileSync(
          dir + '/pack.json',
          JSON.stringify({ icons: { 'item/iron-plate': { class: 'c', w: 64, h: 64 } }, made_from: { game_version: version } }),
          'utf8',
        );
      };
      writeKit(wsKit, '2.0.10');
      writeKit(cfgKit, '2.0.25');

      expect(resolveKitDir({ configuredPath: '', workspaceRoots: [wsDir] })).toBe(wsKit);
      expect(resolveKitDir({ configuredPath: cfgKit, workspaceRoots: [wsDir] })).toBe(cfgKit);

      const loaded = loadKitManifestOrWireframe(cfgKit);
      expect(loaded.isWireframe).toBe(false);
      expect(loaded.label).toBe('Factorio 2.0.25');
      expect(loadKitManifestOrWireframe(null).isWireframe).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('reads committed Git HEAD source and reports untracked or non-git files cleanly', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'fui-vsc-git-'));
    try {
      const nonGitFile = join(tmp, 'loose.fui.html');
      writeFileSync(nonGitFile, '<fui-frame />', 'utf8');
      const nonGitRes = readGitHeadFile(nonGitFile);
      expect(nonGitRes.ok).toBe(false);
      if (!nonGitRes.ok) expect(nonGitRes.reason).toBe('not-git');

      const repoDir = join(tmp, 'repo');
      mkdirSync(repoDir, { recursive: true });
      const git = (args: string[]) =>
        execFileSync('git', args, {
          cwd: repoDir,
          encoding: 'utf8',
          env: {
            ...process.env,
            GIT_AUTHOR_NAME: 'Test',
            GIT_AUTHOR_EMAIL: 'test@example.com',
            GIT_COMMITTER_NAME: 'Test',
            GIT_COMMITTER_EMAIL: 'test@example.com',
          },
        });
      git(['init']);
      const tracked = join(repoDir, 'offer.fui.html');
      writeFileSync(tracked, '<fui-frame caption="Committed" />', 'utf8');
      git(['add', 'offer.fui.html']);
      git(['commit', '-m', 'init']);

      // Modify working copy and verify readGitHeadFile returns the committed HEAD contents.
      writeFileSync(tracked, '<fui-frame caption="Modified" />', 'utf8');
      const trackedRes = readGitHeadFile(tracked);
      expect(trackedRes.ok).toBe(true);
      if (trackedRes.ok) {
        expect(trackedRes.source).toBe('<fui-frame caption="Committed" />');
        expect(trackedRes.commitShort.length).toBeGreaterThanOrEqual(7);
      }

      const untracked = join(repoDir, 'new.fui.html');
      writeFileSync(untracked, '<fui-frame />', 'utf8');
      const untrackedRes = readGitHeadFile(untracked);
      expect(untrackedRes.ok).toBe(false);
      if (!untrackedRes.ok) expect(untrackedRes.reason).toBe('untracked');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('ships runnable bundled dist/kit-cli/bin.js and valid dist/extension.cjs', () => {
    const kitCliPath = join(APP_ROOT, 'dist/kit-cli/bin.js');
    const extPath = join(APP_ROOT, 'dist/extension.cjs');
    const webviewJsPath = join(APP_ROOT, 'dist/webview/webview.js');
    const webviewCssPath = join(APP_ROOT, 'dist/webview/webview.css');
    const wasmPath = join(APP_ROOT, 'dist/webview/glue.wasm');

    if (!existsSync(extPath)) {
      throw new Error('Missing dist outputs; run pnpm --filter @factorio-menu-designer/vscode build first.');
    }

    expect(existsSync(kitCliPath)).toBe(true);
    expect(existsSync(webviewJsPath)).toBe(true);
    expect(existsSync(webviewCssPath)).toBe(true);
    expect(existsSync(wasmPath)).toBe(true);

    const helpOut = execFileSync(process.execPath, [kitCliPath, '--help'], { encoding: 'utf8' });
    expect(helpOut).toContain('Extract Factorio UI styles, sprites, fonts, and icons');

    const checkExtScript = `
      const Module = require('node:module');
      const origLoad = Module._load;
      const noop = () => ({ dispose() {} });
      const stubVscode = {
        StatusBarAlignment: { Right: 2 },
        ViewColumn: { One: 1, Beside: -2 },
        ProgressLocation: { Notification: 15 },
        DiagnosticSeverity: { Error: 0, Warning: 1 },
        CompletionItemKind: { Color: 15, File: 16, TypeParameter: 24, EnumMember: 19, Class: 6 },
        CodeActionKind: { QuickFix: { value: 'quickfix' }, RefactorRewrite: { value: 'refactor.rewrite' } },
        TextEditorRevealType: { InCenterIfOutsideViewport: 2 },
        Uri: { file: (p) => ({ fsPath: p, toString: () => 'file://' + p }), joinPath: (u, s) => ({ fsPath: u.fsPath + '/' + s, toString: () => u.toString() + '/' + s }), from: (x) => x },
        EventEmitter: class { constructor() { this.event = () => noop(); } fire() {} dispose() {} },
        window: {
          createOutputChannel: () => ({ appendLine() {}, show() {}, dispose() {} }),
          createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }),
          createTextEditorDecorationType: () => ({ dispose() {} }),
          onDidChangeActiveTextEditor: noop,
          onDidChangeTextEditorSelection: noop,
          visibleTextEditors: [],
        },
        workspace: {
          textDocuments: [],
          workspaceFolders: [],
          getConfiguration: () => ({ get: (_k, d) => d }),
          registerTextDocumentContentProvider: noop,
          onDidOpenTextDocument: noop,
          onDidSaveTextDocument: noop,
          onDidChangeTextDocument: noop,
          onDidCloseTextDocument: noop,
          onDidChangeConfiguration: noop,
          createFileSystemWatcher: () => ({ onDidChange: noop, onDidCreate: noop, dispose: () => {} }),
        },
        languages: {
          createDiagnosticCollection: () => ({ set() {}, delete() {}, dispose() {} }),
          registerHoverProvider: noop,
          registerCompletionItemProvider: noop,
          registerCodeActionsProvider: noop,
          registerCodeLensProvider: noop,
          registerDocumentFormattingEditProvider: noop,
        },
        commands: {
          registerCommand: noop,
          executeCommand: async () => undefined,
        },
      };
      Module._load = (id, parent, isMain) => (id === 'vscode' ? stubVscode : origLoad(id, parent, isMain));
      const ext = require(${JSON.stringify(extPath)});
      if (typeof ext.activate !== 'function' || typeof ext.deactivate !== 'function') process.exit(2);
      const api = ext.activate({
        extensionUri: stubVscode.Uri.file('/tmp/ext'),
        globalStorageUri: stubVscode.Uri.file('/tmp/global'),
        subscriptions: [],
        workspaceState: { get: () => undefined, update: async () => undefined },
      });
      if (api.getKitLabel() !== 'Wireframe') process.exit(3);
      ext.deactivate();
    `;
    execFileSync(process.execPath, ['-e', checkExtScript], { encoding: 'utf8' });
  });
});
