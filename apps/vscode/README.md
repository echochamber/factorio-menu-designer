# When you need the VS Code extension (`apps/vscode`)

Use this guide when developing, launching locally, or packaging the **Factorio Menu Designer** VS Code extension (native editor + companion preview and picker webview). If you want the standalone Chromium browser app instead, read [../../README.md](../../README.md); if you are changing shared layers across hosts, read [../../docs/architecture.md](../../docs/architecture.md).

## Running in Extension Development Host

1. Build all workspace layers and the extension bundles from the repository root:

```sh
pnpm build
```

2. Launch VS Code pointing at `apps/vscode` from the repository root:

```sh
code --extensionDevelopmentPath="$PWD/apps/vscode" "$PWD"
```

3. Open any `*.fui.html`, `*.fui.yaml`, `*.fui.yml`, or `*.fui.lua` file (for example in `examples/`), or add `@fui-menu` to the first 5 lines of any `.html` / `.yaml` / `.lua` file, then click **Live Preview** in the line-0 CodeLens or press `Cmd+Alt+P` (`Ctrl+Alt+P`).

## Features Included

- **Native editing + live sync:** Edit Factorio menu files directly in VS Code buffers with native Vim/Emacs keybindings, AI edits, Git gutters, Format Document (`Shift+Alt+F`), and Undo/Redo.
- **Language providers (`ext/src/providers.ts`):** Problems panel diagnostics, Factorio 2.0 hover docs with Quick Reference links, context-filtered style completions, `i/` / `e/` / `u/` abbreviated sprite completions, `Cmd+.` Quick Fixes (`Pick Style...`, `Pick Sprite...`, `Pick Font...`, `Pick Color...`, `Insert Rich-Text Icon...`, enum swaps, HTML/YAML/Lua conversion), and top-of-file CodeLens actions.
- **Companion Webview (`webview/`):** Mounts `@factorio-menu-designer/workbench-ui` inside a strict-CSP Webview panel with live Factorio 2.0 widgets, `Inspect` click-to-reveal-line, interactive `wasmoon` Lua 5.4 runtime (auto-pairing sibling `<name>.preview.lua`), Visual Style/Sprite/Font/Color pickers with transient preview hover, offline Quick Reference modal, and `control.lua` / `data.lua` generation.
- **Git `HEAD` diffs & `vscode.diff`:** Automatically compare generated `control.lua` and `data.lua` against the last Git commit (`HEAD`) in either the Companion diff tab or VS Code's native diff editor (`fui-generated://`).
- **Offline Kit Extraction:** Bundled `dist/kit-cli/bin.js` extracts styles, chrome, fonts, and sprites from your local Factorio installation into `globalStorageUri/kit` in the background (`Extract Kit from Local Factorio`), or select an existing kit folder via `Select Extracted Kit Folder...`. No Factorio game art is bundled in the extension.

## Settings

| Setting | Default | Purpose |
| :--- | :--- | :--- |
| `factorioMenuDesigner.kitPath` | `""` | Path to an extracted kit folder containing `pack.json` and `kit.css` |
| `factorioMenuDesigner.factorioPath` | `""` | Optional Factorio binary path (`FACTORIO_BIN`) for extraction |
| `factorioMenuDesigner.luaEmitFormat` | `"vanilla"` | Default `control.lua` output (`"vanilla"` or `"flib"`) |
| `factorioMenuDesigner.codeLens.enabled` | `true` | Toggle the top-of-file CodeLens bar |

## Packaging a Local `.vsix`

```sh
pnpm --filter @factorio-menu-designer/vscode package:vsix
```
