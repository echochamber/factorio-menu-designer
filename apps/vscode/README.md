# Factorio Menu Designer

Design Factorio 2.0 mod menus in HTML, YAML, or `flib_gui` Lua directly inside VS Code, preview them live with your local Factorio art, test `on_gui_*` events in Lua 5.4, and generate `control.lua` and `data.lua`.

## Quick start

1. **Create or open a menu file:** Run **Factorio Menu Designer: New Factorio Menu** from the Command Palette, open any `*.fui.html`, `*.fui.yaml`, `*.fui.yml`, or `*.fui.lua` file, or add `@fui-menu` in the first 5 lines of an `.html`, `.yaml`, or `.lua` file.
2. **Open the live preview:** Click **Live Preview** at the top of the file or press `Cmd+Alt+P` (`Ctrl+Alt+P`).
3. **Load your local Factorio art:** Click **Extract Kit** in the preview header (or run **Factorio Menu Designer: Extract Kit from Local Factorio**). Styles, sprites, and fonts are extracted locally from your Factorio installation. Without a local install, the preview runs in wireframe mode.

## What you get

- **Live Factorio 2.0 preview:** Interactive frames, tabs, dropdowns, sliders, checkboxes, switches, list boxes, rich text (`[img=...]`), and scale toggle.
- **Visual Style, Sprite, Font, and Color pickers:** Browse Factorio styles with live hover previews and Factorio-categorized sprites (`i/`, `e/`, `u/` shorthand search).
- **Native editor intelligence:** Real-time schema and sprite diagnostics in the Problems panel, Factorio 2.0 hover docs, context-aware completions, quick fixes, formatting, and lossless HTML / YAML / `flib_gui` Lua conversion.
- **Interactive Lua 5.4 testing:** Pair a sibling `<name>.preview.lua` file to run `defines.events.on_gui_*` handlers against the live preview in a sandboxed `wasmoon` runtime.
- **Git `HEAD` Lua diffs:** Compare generated `control.lua` (vanilla or `flib_gui`) and `data.lua` against your last commit (`HEAD`), in the preview panel or VS Code's native diff view.

## Shortcuts

| Action | Shortcut |
| :--- | :--- |
| Open Live Preview | `Cmd+Alt+P` (`Ctrl+Alt+P`) |
| Pick Style | `Cmd+Alt+S` (`Ctrl+Alt+S`) |
| Pick Sprite | `Cmd+Alt+I` (`Ctrl+Alt+I`) |
| Quick Fixes (pickers, enums, format conversion) | `Cmd+.` (`Ctrl+.`) |
| Format Document | `Shift+Alt+F` |

## Settings

| Setting | Default | Purpose |
| :--- | :--- | :--- |
| `factorioMenuDesigner.kitPath` | `""` | Path to an extracted kit folder (`pack.json` and `kit.css`) |
| `factorioMenuDesigner.factorioPath` | `""` | Optional Factorio binary path (`FACTORIO_BIN`) for local extraction |
| `factorioMenuDesigner.luaEmitFormat` | `"vanilla"` | Default `control.lua` output (`"vanilla"` or `"flib"`) |
| `factorioMenuDesigner.codeLens.enabled` | `true` | Show the top-of-file CodeLens bar |

## Manual install & verification

Download a `.vsix` from [GitHub Releases](https://github.com/echochamber/factorio-menu-designer/releases) and install it with:

```sh
code --install-extension factorio-menu-designer-*.vsix
```

Verify release build provenance with the GitHub CLI:

```sh
gh attestation verify factorio-menu-designer-*.vsix -R echochamber/factorio-menu-designer
```

Looking for the standalone Chromium browser workbench or contributor docs? See the [Factorio Menu Designer repository](https://github.com/echochamber/factorio-menu-designer).

## License & Factorio assets

MIT licensed ([LICENSE](https://github.com/echochamber/factorio-menu-designer/blob/main/LICENSE)). No Factorio game art is bundled in this extension; styles, sprites, and fonts extracted from your local Factorio installation remain Wube Software Ltd. property under the Factorio Terms of Service. Factorio Menu Designer is unaffiliated with Wube Software Ltd.
