// VS Code native language providers (Diagnostics, Hover, Completion, CodeAction, CodeLens, Formatting).
import { parseBlueprintAuto, type PackCatalog } from '@echochamber/factorio-menu-designer';
import * as vscode from 'vscode';
import { blueprintFormatForFile, isBlueprintFileName, isBlueprintText } from './blueprint-files.js';

export function isBlueprintDocument(doc: vscode.TextDocument): boolean {
  if (isBlueprintFileName(doc.fileName)) return true;
  const headerLines = Math.min(5, doc.lineCount);
  const header = headerLines > 0 ? doc.getText(new vscode.Range(0, 0, headerLines, 0)) : '';
  return isBlueprintText(doc.fileName, header);
}
import {
  computeCompletions,
  computeDiagnostics,
  computeFormattedDocument,
  computeHoverContent,
  computeQuickActions,
} from './language-logic.js';

export const BLUEPRINT_DOCUMENT_SELECTORS: vscode.DocumentSelector = ['html', 'yaml', 'lua'].flatMap(
  (language) => [
    { scheme: 'file', language },
    { scheme: 'untitled', language },
  ],
);

export interface ProvidersHostContext {
  getManifest: () => PackCatalog;
  getKitLabel: () => string;
  onDiagnosticsUpdated?: (doc: vscode.TextDocument) => void;
}

export function registerLanguageProviders(
  context: vscode.ExtensionContext,
  host: ProvidersHostContext,
): {
  refreshDiagnostics: (doc: vscode.TextDocument) => void;
  refreshAllOpenDiagnostics: () => void;
  refreshCodeLenses: () => void;
} {
  const diagnostics = vscode.languages.createDiagnosticCollection('factorio-menu-designer');
  const codeLensEmitter = new vscode.EventEmitter<void>();
  context.subscriptions.push(diagnostics, codeLensEmitter);

  const refreshDiagnostics = (doc: vscode.TextDocument) => {
    if (!isBlueprintDocument(doc)) {
      diagnostics.delete(doc.uri);
      return;
    }
    const text = doc.getText();
    const format = blueprintFormatForFile(doc.fileName, text);
    const { diagnostics: raw } = computeDiagnostics(text, format, host.getManifest());
    const maxLine = Math.max(0, doc.lineCount - 1);
    const mapped = raw.map((d) => {
      const lineIdx = Math.max(0, Math.min(d.line > 0 ? d.line - 1 : 0, maxLine));
      const range = doc.lineAt(lineIdx).range;
      const item = new vscode.Diagnostic(
        range,
        d.message,
        d.severity === 'error' ? vscode.DiagnosticSeverity.Error : vscode.DiagnosticSeverity.Warning,
      );
      item.source = 'factorio-menu-designer';
      return item;
    });
    diagnostics.set(doc.uri, mapped);
    host.onDiagnosticsUpdated?.(doc);
  };

  const refreshAllOpenDiagnostics = () => {
    for (const doc of vscode.workspace.textDocuments) {
      refreshDiagnostics(doc);
    }
  };

  const hoverProvider: vscode.HoverProvider = {
    provideHover(doc, position) {
      if (!isBlueprintDocument(doc)) return null;
      const text = doc.getText();
      const entry = computeHoverContent(text, doc.offsetAt(position));
      if (!entry) return null;

      const md = new vscode.MarkdownString();
      md.appendMarkdown(`**${entry.title}** _(${entry.subtitle})_\n\n`);
      md.appendMarkdown(`${entry.summary}\n\n`);
      if (entry.fields?.length) {
        for (const f of entry.fields) {
          md.appendMarkdown(`- \`${f.name}\`: ${f.desc}\n`);
        }
        md.appendMarkdown('\n');
      }
      if (entry.example) {
        md.appendCodeblock(entry.example, entry.example.trimStart().startsWith('<') ? 'html' : 'lua');
        md.appendMarkdown('\n');
      }
      const cmdArg = encodeURIComponent(JSON.stringify([entry.id]));
      md.appendMarkdown(
        `[Quick Reference](command:factorioMenuDesigner.openDocs?${cmdArg}) | [Factorio Docs](${entry.url})`,
      );
      md.isTrusted = { enabledCommands: ['factorioMenuDesigner.openDocs'] };
      return new vscode.Hover(md);
    },
  };

  const completionProvider: vscode.CompletionItemProvider = {
    provideCompletionItems(doc, position) {
      if (!isBlueprintDocument(doc)) return undefined;
      const text = doc.getText();
      const format = blueprintFormatForFile(doc.fileName, text);
      const lineBefore = doc.lineAt(position.line).text.slice(0, position.character);
      const needsCustomStyles = /(?:^|[\s,{])(?:style|parent)\s*[:=]/.test(lineBefore);
      const customStyles = needsCustomStyles ? parseBlueprintAuto(text, format).styles : [];
      const descriptors = computeCompletions(
        text,
        doc.offsetAt(position),
        format,
        host.getManifest(),
        customStyles,
      );
      return descriptors.map((d) => {
        const vsKind =
          d.kind === 'style'
            ? vscode.CompletionItemKind.Color
            : d.kind === 'sprite'
              ? vscode.CompletionItemKind.File
              : d.kind === 'font'
                ? vscode.CompletionItemKind.TypeParameter
                : d.kind === 'enum'
                  ? vscode.CompletionItemKind.EnumMember
                  : vscode.CompletionItemKind.Class;
        const item = new vscode.CompletionItem(d.label, vsKind);
        item.detail = d.detail;
        if (d.filterText) item.filterText = d.filterText;
        item.insertText = d.insertText;
        if (d.replaceFrom !== undefined && d.replaceTo !== undefined) {
          item.range = new vscode.Range(doc.positionAt(d.replaceFrom), doc.positionAt(d.replaceTo));
        }
        return item;
      });
    },
  };

  const codeActionProvider: vscode.CodeActionProvider = {
    provideCodeActions(doc, range) {
      if (!isBlueprintDocument(doc)) return undefined;
      const text = doc.getText();
      const format = blueprintFormatForFile(doc.fileName, text);
      const descriptors = computeQuickActions(text, doc.offsetAt(range.start), format);
      return descriptors.map((desc) => {
        if (desc.kind === 'command') {
          const action = new vscode.CodeAction(desc.title, vscode.CodeActionKind.QuickFix);
          action.isPreferred = Boolean(desc.preferred);
          action.command = { command: desc.command, title: desc.title };
          return action;
        }
        if (desc.kind === 'edit') {
          const action = new vscode.CodeAction(desc.title, vscode.CodeActionKind.QuickFix);
          const edit = new vscode.WorkspaceEdit();
          edit.replace(
            doc.uri,
            new vscode.Range(doc.positionAt(desc.edit.from), doc.positionAt(desc.edit.to)),
            desc.edit.insert,
          );
          action.edit = edit;
          return action;
        }
        const action = new vscode.CodeAction(desc.title, vscode.CodeActionKind.RefactorRewrite);
        action.command = {
          command: 'factorioMenuDesigner.convertFormat',
          title: desc.title,
          arguments: [desc.toFormat],
        };
        return action;
      });
    },
  };

  const codeLensProvider: vscode.CodeLensProvider = {
    onDidChangeCodeLenses: codeLensEmitter.event,
    provideCodeLenses(doc) {
      const enabled = vscode.workspace
        .getConfiguration('factorioMenuDesigner')
        .get<boolean>('codeLens.enabled', true);
      if (!enabled) return [];
      if (!isBlueprintDocument(doc)) return [];

      const topRange = new vscode.Range(0, 0, 0, 0);
      return [
        new vscode.CodeLens(topRange, {
          title: '$(open-preview) Live Preview',
          command: 'factorioMenuDesigner.openPreview',
        }),
        new vscode.CodeLens(topRange, {
          title: '$(diff) Diff control.lua',
          command: 'factorioMenuDesigner.diffControlLua',
        }),
      ];
    },
  };

  const formattingProvider: vscode.DocumentFormattingEditProvider = {
    provideDocumentFormattingEdits(doc) {
      if (!isBlueprintDocument(doc)) return [];
      const text = doc.getText();
      const format = blueprintFormatForFile(doc.fileName, text);
      const res = computeFormattedDocument(text, format);
      if (!res.ok) {
        void vscode.window.showWarningMessage(`Factorio Menu Designer: ${res.error}`);
        return [];
      }
      if (res.text === text) return [];
      const fullRange = new vscode.Range(doc.positionAt(0), doc.positionAt(text.length));
      return [vscode.TextEdit.replace(fullRange, res.text)];
    },
  };

  context.subscriptions.push(
    vscode.languages.registerHoverProvider(BLUEPRINT_DOCUMENT_SELECTORS, hoverProvider),
    vscode.languages.registerCompletionItemProvider(
      BLUEPRINT_DOCUMENT_SELECTORS,
      completionProvider,
      '"',
      "'",
      ':',
      ' ',
      '/',
      '<',
      '=',
    ),
    vscode.languages.registerCodeActionsProvider(BLUEPRINT_DOCUMENT_SELECTORS, codeActionProvider),
    vscode.languages.registerCodeLensProvider(BLUEPRINT_DOCUMENT_SELECTORS, codeLensProvider),
    vscode.languages.registerDocumentFormattingEditProvider(BLUEPRINT_DOCUMENT_SELECTORS, formattingProvider),
  );

  return {
    refreshDiagnostics,
    refreshAllOpenDiagnostics,
    refreshCodeLenses: () => codeLensEmitter.fire(),
  };
}
