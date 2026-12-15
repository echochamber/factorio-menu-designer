# Factorio Menu Designer

Design Factorio 2.0 mod menus in Lua, preview them with local game art, and export `control.lua` and `data.lua`.

For Factorio mod authors using VS Code, Cursor, Windsurf, Antigravity, or VSCodium.

- **You want the browser workbench or npm packages:** see the [Factorio Menu Designer repo](https://github.com/echochamber/factorio-menu-designer).
- **You want to inspect GUIs inside a running game:** look on the [Factorio Mod Portal](https://mods.factorio.com/).

## Quick start

Open a menu file, launch the preview, and point it at your local Factorio install.

![Factorio Menu Designer live Lua editing and Style Selector in VS Code](media/demo.gif)

1. Open a menu file
   Run New Factorio Menu, open a `*.fui.lua` (or `*.fui.html` / `*.fui.yaml`), or add `@fui-menu` in the first 5 lines.
2. Open Live Preview
   Click Live Preview in the CodeLens bar or press `Cmd+Alt+P` (`Ctrl+Alt+P`).
3. Load local Factorio art
   Click Extract Kit in the preview header to extract styles, sprites, and fonts locally.

> [!NOTE]
> Wireframe mode works without a local Factorio install.

![Wireframe mode preview in VS Code without a local Factorio install](media/wireframe.png)

## Editor tools

Live preview, pickers, diagnostics, and Lua export inside your editor.

![Full VS Code window with Explorer, Lua editor, Factorio 2.1.25 Live Preview, Style Selector, and control.lua](media/vscode-full.gif)

- **Live preview:** Interactive frames, tabs, dropdowns, sliders, checkboxes, switches, list boxes, and rich-text icons.
- **Pickers:** Styles with hover previews, categorized sprites, fonts, and RGB colors.
- **Editor support:** Schema and sprite diagnostics, hover docs, completions, formatting, and Lua/HTML/YAML conversion.
- **Lua 5.4 sandbox:** Pair a sibling `*.preview.lua` file to run `on_gui_*` handlers against the preview.
- **Git diffs:** Diff generated `control.lua` (vanilla or `flib_gui`) and `data.lua` against HEAD.

## Shortcuts

Active inside Factorio menu files.

| Action | Shortcut |
| --- | --- |
| Open Live Preview | `Cmd+Alt+P` (`Ctrl+Alt+P`) |
| Pick Style | `Cmd+Alt+S` (`Ctrl+Alt+S`) |
| Pick Sprite | `Cmd+Alt+I` (`Ctrl+Alt+I`) |
| Quick Fixes | `Cmd+.` (`Ctrl+.`) |
| Format Document | `Shift+Alt+F` |

## Settings

Extension settings for kit paths, Lua output, and CodeLens.

| Setting | Default | Purpose |
| --- | --- | --- |
| `factorioMenuDesigner.kitPath` | `""` | Path to an extracted kit folder (`pack.json` and `kit.css`) |
| `factorioMenuDesigner.factorioPath` | `""` | Optional Factorio binary path for local extraction |
| `factorioMenuDesigner.luaEmitFormat` | `"vanilla"` | Default `control.lua` output (`vanilla` or `flib`) |
| `factorioMenuDesigner.codeLens.enabled` | `true` | Show the top-of-file CodeLens bar |

## Manual install

Install a `.vsix` from GitHub Releases and verify its provenance.

```bash
code --install-extension factorio-menu-designer-*.vsix               # Install a downloaded VSIX
gh attestation verify *.vsix -R echochamber/factorio-menu-designer   # Verify SLSA build provenance
```

- [GitHub Releases](https://github.com/echochamber/factorio-menu-designer/releases): VSIX packages and SHA-256 checksums.
- [Source repository](https://github.com/echochamber/factorio-menu-designer): Browser workbench and npm packages.

## License and game assets

[MIT licensed](https://github.com/echochamber/factorio-menu-designer/blob/main/LICENSE) code; no Factorio game art is bundled.

Not affiliated with Wube Software Ltd. Locally extracted styles, sprites, and fonts remain Wube Software property under the Factorio Terms of Service.

<!-- Built by noslop from README.noslop.json. Edit the plan, then run: readme build README.noslop.json -->
