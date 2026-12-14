# Factorio Menu Designer for VS Code

Design Factorio 2.0 mod menus in HTML, YAML, or `flib_gui` Lua directly inside VS Code, preview them with your local game art, test GUI events in Lua 5.4, and emit `control.lua` and `data.lua`.

Use this guide to install, configure, or build the VS Code extension. If you want the standalone Chromium browser workbench instead, read the [root README](../../README.md); if you are modifying extension internals or IPC contracts, read [docs/vscode-extension.md](../../docs/vscode-extension.md).

## Install

- **VS Code Marketplace / Open VSX:** Search for **Factorio Menu Designer** (`echochamber.factorio-menu-designer`) in the Extensions view (works in VS Code, Cursor, Windsurf, and VSCodium).
- **GitHub Releases (`.vsix`):** Download `factorio-menu-designer-<version>.vsix` from [GitHub Releases](https://github.com/echochamber/factorio-menu-designer/releases) and install it:

```sh
code --install-extension factorio-menu-designer-<version>.vsix
```

Verify the build provenance of any release `.vsix` with the GitHub CLI:

```sh
gh attestation verify factorio-menu-designer-<version>.vsix -R echochamber/factorio-menu-designer
```

- **From source (Extension Development Host):**

```sh
pnpm install
pnpm build
code --extensionDevelopmentPath="$PWD/apps/vscode" "$PWD"
```

## Quick start

1. **Open or create a menu file:** Open any `*.fui.html`, `*.fui.yaml`, `*.fui.yml`, or `*.fui.lua` file (or add `@fui-menu` in the first 5 lines of an `.html`, `.yaml`, or `.lua` file, or run **Factorio Menu Designer: New Factorio Menu** from the Command Palette).
2. **Open the live preview:** Click **Live Preview** in the line-0 CodeLens or press `Cmd+Alt+P` (`Ctrl+Alt+P`).
3. **Load local Factorio art:** Click **Extract Kit** in the preview header (or run **Factorio Menu Designer: Extract Kit from Local Factorio**). The bundled extractor reads styles, sprites, and fonts from your local Factorio install into VS Code's local storage. Without a local install, the preview runs in wireframe mode.

## Features and shortcuts

| Action | Shortcut | What it does |
| :--- | :--- | :--- |
| Open Live Preview | `Cmd+Alt+P` (`Ctrl+Alt+P`) | Opens the live Factorio 2.0 preview beside your editor |
| Pick Style | `Cmd+Alt+S` (`Ctrl+Alt+S`) | Opens the visual Style Selector in the editor column with live hover preview |
| Pick Sprite | `Cmd+Alt+I` (`Ctrl+Alt+I`) | Opens the Factorio-categorized Sprite Selector (`i/`, `e/`, `u/` search) |
| Quick Fixes | `Cmd+.` (`Ctrl+.`) | Open pickers, toggle enum values, or convert between HTML, YAML, and Lua DSL |
| Format Document | `Shift+Alt+F` | Formats `.fui.html`, `.fui.yaml`, and `.fui.lua` files |

- **Native editing and diagnostics:** Live schema and sprite validation in the Problems panel, Factorio 2.0 hover docs, and context-aware completions inside standard VS Code buffers.
- **Git `HEAD` Lua diffs:** Automatically diffs generated `control.lua` (vanilla or `flib_gui`) and `data.lua` against the last Git commit (`HEAD`), in both the Companion tab and VS Code's native diff editor (`VS Code Diff`).
- **Interactive Lua 5.4 testing:** Pairs a sibling `<name>.preview.lua` file and runs `defines.events.on_gui_*` handlers against the live preview via `wasmoon`.

## Settings

| Setting | Default | Purpose |
| :--- | :--- | :--- |
| `factorioMenuDesigner.kitPath` | `""` | Path to an extracted kit folder containing `pack.json` and `kit.css` |
| `factorioMenuDesigner.factorioPath` | `""` | Optional Factorio binary path (`FACTORIO_BIN`) for local extraction |
| `factorioMenuDesigner.luaEmitFormat` | `"vanilla"` | Default `control.lua` output (`"vanilla"` or `"flib"`) |
| `factorioMenuDesigner.codeLens.enabled` | `true` | Toggle the top-of-file CodeLens bar |

## Packaging and releasing (maintainers)

Build a local `.vsix` bundle:

```sh
pnpm build
pnpm package:vscode
```

Automated releases run via `.github/workflows/release-vscode.yml` on tag pushes matching `vscode-v<version>` (or manually via `workflow_dispatch` with `dry_run` enabled by default). The workflow runs `pnpm check`, builds the `.vsix` and `.sha256`, attaches GitHub SLSA build provenance (`actions/attest-build-provenance`), creates a GitHub Release, and publishes to Visual Studio Marketplace (`VSCE_PAT`) and Open VSX (`OVSX_PAT`) when those repository secrets are configured.

## License and Factorio assets

Code is MIT licensed ([LICENSE](LICENSE)). No Factorio game art is bundled in this extension; styles, sprites, and fonts extracted from your local Factorio installation remain Wube Software Ltd. property under the Factorio Terms of Service. Factorio Menu Designer is unaffiliated with Wube Software Ltd.
