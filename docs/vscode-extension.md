# When you need the VS Code extension architecture (`apps/vscode`)

Read this page when modifying how the VS Code extension integrates native language providers, the companion preview webview, bundled kit extraction, or virtual Lua diffs. If you only want to launch or package the extension locally, read [apps/vscode/README.md](../apps/vscode/README.md); if you are changing shared layers across hosts, read [architecture.md](architecture.md).

## Design Summary

The VS Code extension keeps native text editing intact while mounting `@factorio-menu-designer/workbench-ui` in a companion Webview panel:

- **Native editing stays intact:** Authors edit `*.fui.{html,yaml,yml,lua}` (or files with `@fui-menu` / `@fui-blueprint` in the first 5 lines) in regular VS Code text buffers with standard `html`, `yaml`, and `lua` language IDs, preserving keybindings, AI edits, Git gutters, formatting, and atomic Undo/Redo via `vscode.WorkspaceEdit`.
- **Direct workspace access:** The Extension Host reads local files on every buffer edit (`onDidChangeTextDocument`) and pairs sibling `<name>.preview.lua` files for `wasmoon` testing without browser folder permission prompts.
- **Shared preview and pickers:** Mounting `@factorio-menu-designer/workbench-ui` inside the Companion Webview keeps Factorio 2.0 widgets, rich text, Live Preview, `wasmoon` Lua execution, visual pickers, and `control.lua` / `data.lua` diffs in sync with `apps/playground`.

## Extension Layout (`apps/vscode`)

```text
apps/vscode/
  package.json                 # Extension manifest, activation events, commands, settings
  esbuild.config.mjs           # Bundles ext CJS, kit-cli ESM, webview Vite IIFE, and glue.wasm into dist/
  ext/                         # Zone: apps/vscode/ext (Node Extension Host; zero workbench-ui imports)
    tsconfig.json              # ES2023 + node + vscode types (noEmit; checked during pnpm build)
    src/
      extension.ts             # Activation, kit orchestration, decorations, commands, WorkspaceEdit application
      providers.ts             # Diagnostics, Hover, Completion, CodeAction (Cmd+.), CodeLens, Formatter
      companion-panel.ts       # WebviewPanel manager, CSP builder, typed Host <-> Webview message router
      virtual-lua-fs.ts        # Read-only TextDocumentContentProvider (fui-generated://) for Git HEAD vscode.diff
      git-baseline.ts          # Reads committed Git HEAD menu source for automatic Lua diff baselines
      blueprint-files.ts       # *.fui.* / @fui-menu detection and sibling *.preview.lua pairing
      language-logic.ts        # Pure VS Code diagnostics, hover, completions, quick actions, and formatting
      kit-manager.ts           # Locates kit or spawns dist/kit-cli/bin.js asynchronously under progress
      extension.test.ts        # Unit and dist bundle smoke tests
  webview/                     # Zone: apps/vscode/webview (Vite browser bundle; zero vscode imports)
    tsconfig.json              # ES2023 + DOM + zero node/vscode types (noEmit)
    vite.config.ts             # Produces single-bundle dist/webview/webview.{js,css}
    src/
      main.ts                  # Mounts workbench-ui controllers over acquireVsCodeApi()
      shell-html.ts            # Shared workbench DOM shell preserving every workbench-ui element ID
      styles.css               # Companion Webview styles importing @factorio-menu-designer/workbench-ui/styles.css
      vscode-api.ts            # Portable getVsCodeApi() + getState/setState storage adapter
      webview.test.ts          # Storage adapter and shell DOM ID contract tests
  dist/                        # Gitignored build outputs (extension.cjs, kit-cli/*, webview/*)
```

### Isolation Between `ext` and `webview`

Enforced automatically by [tools/checks/dep-graph.mjs](../tools/checks/dep-graph.mjs) and [tools/checks/env-purity.mjs](../tools/checks/env-purity.mjs):

- `apps/vscode/ext` runs on VS Code's Node Extension Host (`env: 'vscode-node'`), imports `@echochamber/factorio-menu-designer`, `@factorio-menu-designer/editor-core`, and `vscode`, and never imports `packages/workbench-ui`, `packages/kit`, or DOM globals.
- `apps/vscode/webview` runs inside VS Code's sandboxed Webview iframe (`env: 'portable-dom'`), imports `@factorio-menu-designer/workbench-ui` and `@factorio-menu-designer/editor-core`, and never imports `vscode` or Node modules.

## Typed Host <-> Workbench Message Flow

```mermaid
sequenceDiagram
  autonumber
  participant Editor as "Native TextEditor (.fui.*)"
  participant Ext as "apps/vscode/ext (Extension Host)"
  participant WV as "apps/vscode/webview (workbench-ui)"

  Editor->>Ext: Open .fui.html or run "Open Live Preview Beside"
  Ext->>WV: Create WebviewPanel + localResourceRoots (dist/webview + kitDir + globalStorage)
  WV-->>Ext: { type: "workbench/ready" }
  Ext->>WV: { type: "kit/loaded", baseUri: asWebviewUri(kitDir), label, wasmUri }
  WV->>WV: setLuaWasmUrl(wasmUri) + new UriBaseAssetProvider(baseUri)
  Ext->>WV: { type: "doc/sync", source, format, selection }
  WV->>WV: parseBlueprintAuto + renderPreviewHtml + UriBaseAssetProvider icons

  Note over Editor,Ext: Native edit in TextDocument
  Editor->>Ext: onDidChangeTextDocument / onDidChangeTextEditorSelection
  Ext->>Ext: validateBlueprint -> DiagnosticCollection; findElementAtCursor
  Ext->>WV: { type: "doc/sync", source, format, selection }

  Note over Editor,WV: Visual Picker invoked from CodeLens / Cmd+. / Palette
  Editor->>Ext: Execute "factorioMenuDesigner.pickStyle" (or pickSprite / pickFont / pickColor)
  Ext->>WV: Reveal Companion Webview + { type: "picker/open", request: { ..., anchorRect: null } }
  WV->>WV: Hovering rows calls onTransientPreview -> Live Preview updates immediately
  WV-->>Ext: { type: "editor/applyEdit", edit: TextEditSpan }
  Ext->>Editor: vscode.workspace.applyEdit(WorkspaceEdit.replace(range, edit.insert))

  Note over Editor,WV: Preview Inspect Click
  WV-->>Ext: { type: "editor/revealLine", line }
  Ext->>Editor: Move selection + editor.revealRange(InCenterIfOutsideViewport)
```

All message shapes (`HostToWorkbenchMessage`, `WorkbenchToHostMessage`, `PickerOpenRequest`, `TextEditSpan`) live in [packages/editor-core/src/protocol.ts](../packages/editor-core/src/protocol.ts) with runtime guards (`isHostToWorkbenchMessage`, `isWorkbenchToHostMessage`).

## Native Language Features

Because `packages/editor-core` compiles under ES2023 with zero DOM or Node imports, the Extension Host runs the same parsing, docs, cursor matching, and edit calculations as Chromium:

| VS Code API | Backed By (`designer` / `editor-core`) | Behavior in Editor |
| :--- | :--- | :--- |
| `DiagnosticCollection` | `parseBlueprintAuto`, `validateBlueprint` | Live error and warning squiggles in Problems panel against `pack.json` |
| `HoverProvider` | `lookupFactorioDoc` | Markdown docs on `<fui-*>`, style specs, and properties |
| `CompletionItemProvider` | `ELEMENT_TYPES`, `isStyleTypeCompatible`, `ENUM_SUGGESTIONS_BY_ATTR`, `abbreviateIconPath` | Type-compatible styles and `i/` / `e/` / `u/` abbreviated icon paths |
| `CodeActionProvider` + `CodeLensProvider` | `findElementAtCursor`, `findStyleDefAtCursor`, `findExtraSpriteAttrAtCursor`, `findRichTextCursorContext` | Line-0 CodeLens bar and `Cmd+.` actions for pickers and format conversion |
| `DocumentFormattingEditProvider` | `formatMarkup`, `formatLua`, `serializeBlueprint` | Format Document (`Shift+Alt+F`) for `.fui.html`, `.fui.yaml`, and `.fui.lua` |
| `TextDocumentContentProvider` + `vscode.diff` | `emitControlLua`, `emitDataLua` | Read-only `fui-generated://` virtual files for native diff views |

## Webview Security and Kit Extraction

1. **Content-Security-Policy** on Webview HTML:
   - `default-src 'none';`
   - `img-src ${webview.cspSource} data: blob:;`
   - `style-src ${webview.cspSource} 'unsafe-inline';` (required for dynamically injected `kit.css` and `<fui-style>` rules)
   - `font-src ${webview.cspSource} data:;` (required because `kit.css` inlines Factorio TTF fonts as base64 data URIs)
   - `script-src 'nonce-${nonce}' 'wasm-unsafe-eval';` (`'wasm-unsafe-eval'` is required by `wasmoon` Lua 5.4 WASM)
   - `connect-src ${webview.cspSource};` (required to fetch `pack.json`, `kit.css`, and `glue.wasm` via `asWebviewUri`)
2. **URI Asset Resolution (`UriBaseAssetProvider`):** Only paths passing `isSafeRelativeAssetPath` and `SAFE_ICON_URL_RE` are rendered.
3. **Bundled Local Kit Extraction (`kit-manager.ts`):**
   - Search order: `factorioMenuDesigner.kitPath` setting, workspace `./factorio-ui-kit` / `./examples/out` / `./.factorio-ui-kit`, then `context.globalStorageUri/kit`.
   - `apps/vscode/esbuild.config.mjs` bundles `@echochamber/factorio-menu-designer-kit` into `dist/kit-cli/bin.js`, which the Extension Host spawns asynchronously with `ELECTRON_RUN_AS_NODE=1` under cancellable progress.
   - Without a local Factorio install, the preview falls back to `WireframeFallbackProvider`.
