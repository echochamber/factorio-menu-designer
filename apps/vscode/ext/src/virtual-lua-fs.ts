// Read-only VS Code TextDocumentContentProvider serving live and checkpoint-generated control.lua and data.lua for vscode.diff.
import * as vscode from 'vscode';

export const FUI_GENERATED_SCHEME = 'fui-generated';

export type GeneratedLuaKind = 'control' | 'data' | 'checkpoint-control' | 'checkpoint-data';

export interface GeneratedLuaQueryOpts {
  fnName?: string;
  emitFormat?: 'vanilla' | 'flib';
}

export interface ParsedGeneratedLuaUri extends GeneratedLuaQueryOpts {
  kind: GeneratedLuaKind;
  sourceUri: string;
}

export function buildGeneratedLuaUri(
  kind: GeneratedLuaKind,
  sourceUri: vscode.Uri,
  opts?: GeneratedLuaQueryOpts,
): vscode.Uri {
  const fileName =
    kind === 'control'
      ? 'control.lua'
      : kind === 'data'
        ? 'data.lua'
        : kind === 'checkpoint-control'
          ? 'checkpoint.control.lua'
          : 'checkpoint.data.lua';
  const params = new URLSearchParams({ src: sourceUri.toString() });
  if (opts?.fnName) params.set('fn', opts.fnName);
  if (opts?.emitFormat) params.set('fmt', opts.emitFormat);
  return vscode.Uri.from({
    scheme: FUI_GENERATED_SCHEME,
    path: `/${kind}/${fileName}`,
    query: params.toString(),
  });
}

export function parseGeneratedLuaUri(uri: vscode.Uri): ParsedGeneratedLuaUri | null {
  if (uri.scheme !== FUI_GENERATED_SCHEME) return null;
  const seg = uri.path.replace(/^\/+/, '').split('/')[0] ?? '';
  if (seg !== 'control' && seg !== 'data' && seg !== 'checkpoint-control' && seg !== 'checkpoint-data') {
    return null;
  }
  const params = new URLSearchParams(uri.query);
  const sourceUri = params.get('src');
  if (!sourceUri) return null;
  const fnName = params.get('fn') || undefined;
  const fmtRaw = params.get('fmt');
  const emitFormat = fmtRaw === 'flib' || fmtRaw === 'vanilla' ? fmtRaw : undefined;
  return { kind: seg, sourceUri, fnName, emitFormat };
}

export class FuiGeneratedLuaProvider implements vscode.TextDocumentContentProvider {
  private readonly emitter = new vscode.EventEmitter<vscode.Uri>();
  private readonly trackedUris = new Map<string, vscode.Uri>();
  readonly onDidChange = this.emitter.event;

  constructor(private readonly provideContent: (parsed: ParsedGeneratedLuaUri) => string) {}

  provideTextDocumentContent(uri: vscode.Uri): string {
    const parsed = parseGeneratedLuaUri(uri);
    if (!parsed) return '';
    this.trackedUris.set(uri.toString(), uri);
    return this.provideContent(parsed);
  }

  notifyChangedForSource(sourceUri: string): void {
    for (const uri of this.trackedUris.values()) {
      const parsed = parseGeneratedLuaUri(uri);
      if (parsed && parsed.sourceUri === sourceUri) {
        this.emitter.fire(uri);
      }
    }
  }

  notifyAllChanged(): void {
    for (const uri of this.trackedUris.values()) {
      this.emitter.fire(uri);
    }
  }

  dispose(): void {
    this.trackedUris.clear();
    this.emitter.dispose();
  }
}
