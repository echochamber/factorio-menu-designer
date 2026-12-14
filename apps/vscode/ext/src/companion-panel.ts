// Singleton Companion WebviewPanel manager enforcing strict CSP and typed Host <-> Webview messaging.
import { randomBytes } from 'node:crypto';
import * as vscode from 'vscode';
import {
  isWorkbenchToHostMessage,
  type HostToWorkbenchMessage,
  type WorkbenchToHostMessage,
} from '@factorio-menu-designer/editor-core';

export interface CompanionPanelCallbacks {
  onReady: () => void;
  onMessage: (msg: WorkbenchToHostMessage) => void;
  onDidDispose?: () => void;
  onDidChangeViewState?: (visible: boolean) => void;
}

export interface CompanionPanelOptions {
  mode?: 'companion' | 'picker';
  viewType?: string;
  title?: string;
}

const SINGLETON_QUEUE_TYPES = new Set<HostToWorkbenchMessage['type']>([
  'kit/loaded',
  'config/sync',
  'checkpoint/sync',
  'test-lua/sync',
  'doc/sync',
]);

export class CompanionPanelManager {
  private panel: vscode.WebviewPanel | null = null;
  private ready = false;
  private kitDir: string | null = null;
  private readonly pendingQueue: HostToWorkbenchMessage[] = [];
  private readonly mode: 'companion' | 'picker';
  private readonly viewType: string;
  private readonly title: string;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly globalStorageUri: vscode.Uri,
    private readonly callbacks: CompanionPanelCallbacks,
    opts: CompanionPanelOptions = {},
  ) {
    this.mode = opts.mode ?? 'companion';
    this.viewType = opts.viewType ?? 'factorioMenuDesigner.preview';
    this.title = opts.title ?? 'Factorio Live Preview';
  }

  isOpen(): boolean {
    return this.panel !== null;
  }

  setTitle(title: string): void {
    if (this.panel) this.panel.title = title;
  }

  setKitDir(dir: string | null): void {
    this.kitDir = dir;
    if (this.panel) {
      this.panel.webview.options = {
        enableScripts: true,
        localResourceRoots: this.buildLocalResourceRoots(),
      };
    }
  }

  getKitBaseUri(): string | null {
    if (!this.panel || !this.kitDir) return null;
    return this.panel.webview.asWebviewUri(vscode.Uri.file(this.kitDir)).toString();
  }

  getWasmUri(): string | null {
    if (!this.panel) return null;
    return this.panel.webview
      .asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'dist/webview/glue.wasm'))
      .toString();
  }

  show(preserveFocus = true, viewColumn: vscode.ViewColumn = vscode.ViewColumn.Beside): vscode.WebviewPanel {
    if (this.panel) {
      this.panel.reveal(viewColumn, preserveFocus);
      return this.panel;
    }

    const panel = vscode.window.createWebviewPanel(
      this.viewType,
      this.title,
      { viewColumn, preserveFocus },
      {
        enableScripts: true,
        retainContextWhenHidden: this.mode !== 'picker',
        localResourceRoots: this.buildLocalResourceRoots(),
      },
    );

    this.panel = panel;
    this.ready = false;
    this.pendingQueue.length = 0;

    panel.onDidDispose(() => {
      if (this.panel === panel) {
        this.panel = null;
        this.ready = false;
        this.pendingQueue.length = 0;
        this.callbacks.onDidDispose?.();
      }
    });

    panel.onDidChangeViewState((ev) => {
      this.callbacks.onDidChangeViewState?.(ev.webviewPanel.visible);
    });

    panel.webview.onDidReceiveMessage((raw: unknown) => {
      if (!isWorkbenchToHostMessage(raw)) return;
      if (raw.type === 'workbench/ready') {
        this.ready = true;
        this.callbacks.onReady();
        const queued = this.pendingQueue.splice(0, this.pendingQueue.length);
        for (const item of queued) {
          void panel.webview.postMessage(item);
        }
      }
      this.callbacks.onMessage(raw);
    });

    panel.webview.html = this.renderHtml(panel.webview);
    return panel;
  }

  post(msg: HostToWorkbenchMessage): void {
    if (!this.panel) return;
    if (!this.ready) {
      if (SINGLETON_QUEUE_TYPES.has(msg.type)) {
        const existing = this.pendingQueue.findIndex((m) => m.type === msg.type);
        if (existing !== -1) this.pendingQueue.splice(existing, 1);
      }
      this.pendingQueue.push(msg);
      return;
    }
    void this.panel.webview.postMessage(msg);
  }

  dispose(): void {
    this.panel?.dispose();
    this.panel = null;
    this.ready = false;
    this.pendingQueue.length = 0;
  }

  private buildLocalResourceRoots(): vscode.Uri[] {
    const roots: vscode.Uri[] = [
      vscode.Uri.joinPath(this.extensionUri, 'dist/webview'),
      this.globalStorageUri,
      ...(vscode.workspace.workspaceFolders ?? []).map((f) => f.uri),
    ];
    if (this.kitDir) {
      roots.push(vscode.Uri.file(this.kitDir));
    }
    return roots;
  }

  private renderHtml(webview: vscode.Webview): string {
    const nonce = randomBytes(16).toString('base64url');
    const cssUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'dist/webview/webview.css'));
    const jsUri = webview.asWebviewUri(vscode.Uri.joinPath(this.extensionUri, 'dist/webview/webview.js'));

    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource} data: blob:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `font-src ${webview.cspSource} data:`,
      `script-src ${webview.cspSource} 'nonce-${nonce}' 'wasm-unsafe-eval'`,
      `connect-src ${webview.cspSource}`,
    ].join('; ');

    const escapedTitle = this.title
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <title>${escapedTitle}</title>
    <style id="kit-css"></style>
    <style id="custom-css"></style>
    <style id="preview-icon-css"></style>
    <link rel="stylesheet" href="${cssUri.toString()}" />
  </head>
  <body data-wv-mode="${this.mode}">
    <div id="app"></div>
    <script type="module" nonce="${nonce}" src="${jsUri.toString()}"></script>
  </body>
</html>`;
  }
}
