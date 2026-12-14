# When you need the repository architecture guide

Read this page when you are deciding where new code belongs, adding a workspace package, debugging a layer or environment-purity failure, or checking how `apps/playground` and `apps/vscode` share UI and editor logic. If you just want to run the workbench or extract assets from Factorio, read [README.md](../README.md) or [packages/kit/README.md](../packages/kit/README.md) instead; if you are working on the VS Code extension specifically, read [apps/vscode/README.md](../apps/vscode/README.md) or [vscode-extension.md](vscode-extension.md).

## Architectural Goal

Every prototype feature in **Factorio Menu Designer** (parsing, schema validation, Lua codegen, formatting, offline API docs, visual Style/Sprite/Font/Color pickers, live Factorio 2.0 widgets, and interactive `wasmoon` testing) ships once and works across both runtime hosts:

1. **Standalone Chromium Workbench** (`apps/playground`): owns CodeMirror 6, File System Access API (`LocalFolderAssetProvider`), `watchDirectory`, IndexedDB handle persistence, and `localStorage`.
2. **VS Code Extension** (`apps/vscode/ext` + `apps/vscode/webview`): lets VS Code's native buffer own `*.fui.{lua,html,yaml,yml}` (and `@fui-menu` / `@fui-blueprint`) text editing, diagnostics, hover, completion, and formatting, while a companion Webview mounts `@factorio-menu-designer/workbench-ui` directly.

## Directed Layer Graph

```mermaid
flowchart TB
  subgraph L3["Layer 3: Host Shells"]
    PG["apps/playground\n(Chromium + CodeMirror 6 + FS API)"]
    VSE["apps/vscode/ext\n(VS Code Node Host)"]
    VSW["apps/vscode/webview\n(VS Code Companion Webview)"]
  end

  subgraph L2["Layer 2: Portable UI Runtime"]
    WUI["packages/workbench-ui\n(Live Preview, Pickers, Docs Modal, Lua Sandbox)"]
  end

  subgraph L1["Layer 1: Pure Intelligence and CLI Extractor"]
    EC["packages/editor-core\n(Cursor AST, Formatters, Docs, Diff, Protocol)"]
    KIT["packages/kit\n(Factorio CLI Extractor and CSS Compiler)"]
  end

  subgraph L0["Layer 0: Foundation Library"]
    DES["packages/designer\n(@echochamber/factorio-menu-designer)"]
  end

  PG --> WUI
  PG --> EC
  PG --> DES
  VSW --> WUI
  VSW --> EC
  VSW --> DES
  VSE --> EC
  VSE --> DES
  WUI --> EC
  WUI --> DES
  EC --> DES
  KIT --> DES
```

*Notes:* Arrows show permitted static and runtime dependency directions. Notice that `apps/vscode/ext` and `apps/vscode/webview` are isolated siblings: neither may import the other, keeping extension-host Node code and Webview DOM code strictly separated over typed `postMessage`. Meanwhile `packages/kit` depends downward on Layer 0 (`@echochamber/factorio-menu-designer/style-types`) so pure browser and Webview bundles never pull in Node filesystem or child-process code, and `apps/vscode/dist/kit-cli/bin.js` bundles the CLI separately so `ext/src` never imports `packages/kit`.

## Workspace Zone and Package Matrix

| Zone / Directory | Package Name | Distributable | Runtime Environment | Allowed Internal Imports |
| :--- | :--- | :--- | :--- | :--- |
| `packages/designer` | `@echochamber/factorio-menu-designer` | npm library | Pure ES2023 | none |
| `packages/kit` | `@echochamber/factorio-menu-designer-kit` | npm CLI + lib | Node 22+ | `packages/designer` |
| `packages/editor-core` | `@factorio-menu-designer/editor-core` | private workspace | Pure ES2023 | `packages/designer` |
| `packages/workbench-ui` | `@factorio-menu-designer/workbench-ui` | private workspace | Portable DOM | `packages/designer`, `packages/editor-core` |
| `apps/playground` | `@factorio-menu-designer/playground` | Vite static site | Chromium DOM | `packages/designer`, `packages/editor-core`, `packages/workbench-ui` |
| `apps/vscode/ext` | `factorio-menu-designer` | `.vsix` Node bundle | VS Code Ext Host | `packages/designer`, `packages/editor-core` |
| `apps/vscode/webview` | `factorio-menu-designer` | `.vsix` Webview bundle | Portable DOM | `packages/designer`, `packages/editor-core`, `packages/workbench-ui` |

*Notes:* Only `@echochamber/factorio-menu-designer` (`packages/designer`) and `@echochamber/factorio-menu-designer-kit` (`packages/kit`) are publishable (`publishConfig.access` set to `"public"`). Internal packages (`@factorio-menu-designer/*`) set `"private": true` and are bundled directly into `apps/playground` and `apps/vscode`.

## The Host-to-Workbench Abstraction Seam

To share UI features between Chromium and VS Code without duplicating DOM or picker code, `packages/workbench-ui` delegates all host-owned concerns through four narrow boundaries:

1. **`WorkbenchHostBridge` (`packages/editor-core/src/protocol.ts`):**
   - `applyEdit(edit: TextEditSpan)`: returns atomic `{ from, to, insert, nextCursor, label }` spans. CodeMirror applies them as a transaction; VS Code applies them as `vscode.WorkspaceEdit.replace` (preserving native Undo/Redo).
   - `revealLine(line: number)`: moves focus to a widget's source line on `Inspect` click or diagnostic click.
   - `copyText(text, label)` and `showToast(message)`.
2. **`WorkbenchStorageAdapter` (`packages/editor-core/src/protocol.ts`):**
   - Abstracts simple string key-value preferences (starred style shortlist, Lua console expand state). `apps/playground` injects `window.localStorage`; VS Code injects `vscode.getState` / `globalState`; tests use `MemoryStorageAdapter`.
3. **`AssetProvider` (`packages/workbench-ui/src/assets.ts`):**
   - `WireframeFallbackProvider`: zero-art built-in Factorio fallback styles and mock icons.
   - `LocalFolderAssetProvider` (`apps/playground/src/local-folder-assets.ts`): Chromium `FileSystemDirectoryHandle` producing `blob:` icon URLs.
   - `UriBaseAssetProvider` (`packages/workbench-ui/src/assets.ts`): fetches `kit.css`, `pack.json`, and safe URL-encoded icon paths from any HTTP or VS Code `webview.asWebviewUri(...)` base URI (`SAFE_ICON_URL_RE`).
4. **Dual-Mode Pickers & External WASM URL:**
   - `PickerSuiteController` accepts `anchorRect: AnchorRectLike | null`. When provided (Browser CodeMirror), it anchors below the active line and smoothly lifts the editor pane via CSS transform (`--editor-lift-y`) with `#picker-doc-callout` pinned above the line. When `null` (VS Code Companion Webview), it docks centered inside the Webview with the doc callout positioned cleanly above it.
   - `setLuaWasmUrl(url)` lets Vite (`?url`) or VS Code (`asWebviewUri`) configure `wasmoon`'s `glue.wasm` outside portable source files.

## Where New Code Goes

| Kind of Change | Target Package | Reason |
| :--- | :--- | :--- |
| Lua DSL (default), optional `<fui-*>` HTML / YAML parser, validator, preview HTML renderer, Lua emitters, `style-types` | `packages/designer` | Shared across all npm consumers, CLI, Browser, and VS Code |
| Factorio `--dump-data` extraction, PNG atlas decoding, CSS compilation | `packages/kit` | Node-only CLI pipeline |
| Cursor element detection, `TextEditSpan` edits, formatters, offline Factorio docs, line diffing, sprite taxonomy, swatch helpers, IPC message contracts | `packages/editor-core` | Needed by both VS Code Extension Host (Node) and Webview / Browser |
| Interactive preview state, `wasmoon` sandbox, Style/Sprite/Font/Color pickers, Quick Reference modal, Icons/Styles catalog browsers, `UriBaseAssetProvider`, shared CSS | `packages/workbench-ui` | Shared UI mounted by both `apps/playground` and `apps/vscode/webview` |
| CodeMirror 6 wrapper, Chromium FS watcher, IndexedDB handles, topbar shell | `apps/playground` | Browser-specific host adapters |
| VS Code `DiagnosticCollection`, `HoverProvider`, `CompletionItemProvider`, `CodeActionProvider`, `WebviewPanel` extension controller | `apps/vscode/ext` + `apps/vscode/webview` | VS Code extension sharing `workbench-ui` and `editor-core` |

## Verification and Guardrails (`tools/checks`)

All checks run locally in under a few seconds and execute automatically on `git push` via `.githooks/pre-push`:

- **`tools/checks/dep-graph.mjs`:** Single source of truth `ZONES` table, fail-closed file classification, acyclic architecture check, and workspace `package.json` parity (`workspace:*` enforcement and private-vs-publishable rules).
- **`tools/checks/code-health.mjs`:** Lexer-backed two-channel import scanner (`runtime` + `import type`) verifying every edge against `ZONES` and running Tarjan SCC detection to guarantee zero circular runtime dependencies.
- **`tools/checks/env-purity.mjs`:** Enforces per-zone runtime walls (no DOM/Node in `pure`, no DOM in `kit`, no `localStorage`/`indexedDB`/`showDirectoryPicker`/`@codemirror/*`/`node:*`/`?url` in `portable-dom`).
- **`tools/checks/asset-guard.mjs`:** Rejects Factorio game art (`.png`, `.ttf`, `.ogg`) and generated kit files (`kit.css`, `pack.json`, `icons.css`, `data-raw-dump.json`) anywhere in tracked source trees or npm tarballs.
- **`tools/checks/build-hygiene.mjs` & `tools/checks/untracked-files.mjs`:** Prevents stale `dist/` artifacts, private `@factorio-menu-designer/*` or `workspace:*` leaks inside publishable `dist/` files, and untracked source files.
- **`tools/checks/verify-packed.test.mjs`:** Packs both `@echochamber/factorio-menu-designer` and `@echochamber/factorio-menu-designer-kit` with `pnpm pack` into a temp directory and imports every declared export subpath in an isolated `node --input-type=module` process.
- **`tools/checks/docs-map.test.mjs`:** Ensures every workspace package appears in `AGENTS.md` and `docs/architecture.md` and enforces zero em dashes across all `.md` files.
