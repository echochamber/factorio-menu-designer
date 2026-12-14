# Factorio Menu Designer

Design Factorio 2.0 mod menus in flib_gui Lua (or optional HTML/YAML) in VS Code, preview with local game art, and emit Lua.

Built for Factorio mod authors editing menus in VS Code, Cursor, Windsurf, Antigravity, or VSCodium.

- **You want the standalone Chromium browser workbench or npm packages:** see the [Factorio Menu Designer repository](https://github.com/echochamber/factorio-menu-designer).
- **You want to inspect GUIs inside a running Factorio game:** browse the [Factorio Mod Portal](https://mods.factorio.com/) for an in-game inspector.

## Quick start

Create a menu file, open the companion preview beside your editor, and extract art from your local Factorio install.

![Style Selector and Factorio Live Preview in VS Code](media/preview.jpg)

1. Create or open a menu file
   Run New Factorio Menu, open a `*.fui.lua` file (or optional `*.fui.html` / `*.fui.yaml`), or add `@fui-menu` in the first 5 lines.
2. Open the live preview
   Click Live Preview in the top CodeLens bar or press `Cmd+Alt+P` (`Ctrl+Alt+P`).
3. Load local Factorio art
   Click Extract Kit in the preview header to extract styles, sprites, and fonts from your local Factorio installation.

> [!NOTE]
> Without a local Factorio installation, the preview and pickers run in built-in wireframe mode.

## What the extension gives you

Native editor diagnostics and visual pickers sit beside an interactive Factorio 2.0 preview and Lua generator.

- **Live Factorio 2.0 preview:** Renders interactive frames, tabs, dropdowns, sliders, checkboxes, switches, list boxes, and rich-text icons.
- **Visual pickers:** Pick styles with live hover previews, Factorio-categorized sprites, fonts, and RGB colors.
- **Native editor intelligence:** Schema and sprite diagnostics, Factorio 2.0 hover docs, completions, formatting, and Lua, HTML, and YAML conversion.
- **Interactive Lua 5.4 testing:** Pairs a sibling `*.preview.lua` file to run `on_gui_*` handlers against the live preview.
- **Git HEAD Lua diffs:** Diffs generated `control.lua` (vanilla or `flib_gui`) and `data.lua` against your last commit.

## Shortcuts

Keyboard shortcuts active inside Factorio menu files.

| Action | Shortcut |
| --- | --- |
| Open Live Preview | `Cmd+Alt+P` (`Ctrl+Alt+P`) |
| Pick Style | `Cmd+Alt+S` (`Ctrl+Alt+S`) |
| Pick Sprite | `Cmd+Alt+I` (`Ctrl+Alt+I`) |
| Quick Fixes (pickers, enums, format conversion) | `Cmd+.` (`Ctrl+.`) |
| Format Document | `Shift+Alt+F` |

## Settings

Configure extracted kit paths, default Lua output format, and CodeLens visibility.

| Setting | Default | Purpose |
| --- | --- | --- |
| `factorioMenuDesigner.kitPath` | `""` | Path to an extracted kit folder (`pack.json` and `kit.css`) |
| `factorioMenuDesigner.factorioPath` | `""` | Optional Factorio binary path for local extraction |
| `factorioMenuDesigner.luaEmitFormat` | `"vanilla"` | Default `control.lua` output (`vanilla` or `flib`) |
| `factorioMenuDesigner.codeLens.enabled` | `true` | Show the top-of-file CodeLens bar |

## Manual install and verification

Install a release VSIX directly from GitHub Releases and verify its build provenance.

```bash
code --install-extension factorio-menu-designer-*.vsix               # Install a downloaded VSIX from GitHub Releases
gh attestation verify *.vsix -R echochamber/factorio-menu-designer   # Verify SLSA build provenance of the VSIX
```

- [GitHub Releases](https://github.com/echochamber/factorio-menu-designer/releases): Download release VSIX packages and SHA-256 checksums.
- [Factorio Menu Designer repository](https://github.com/echochamber/factorio-menu-designer): Source code, standalone Chromium workbench, and npm packages.

## License and Factorio assets

Code uses the MIT License; locally extracted Factorio graphics remain Wube Software property.

Code is licensed under the MIT License in [LICENSE](https://github.com/echochamber/factorio-menu-designer/blob/main/LICENSE). No Factorio game art is bundled; locally extracted styles, sprites, and fonts remain Wube Software property under the Factorio Terms of Service. Factorio Menu Designer is unaffiliated with Wube Software.

<!-- Built by noslop from README.noslop.json. Edit the plan, then run: readme build README.noslop.json -->
