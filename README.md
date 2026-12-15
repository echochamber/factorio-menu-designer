# Factorio Menu Designer

Design Factorio 2.0 mod menus in Lua, preview them with your local game art, and export `control.lua` and `data.lua`.

For Factorio mod authors. Use the VS Code extension or run the browser workbench locally.

- **You want to inspect GUIs inside a running game:** look on the [Factorio Mod Portal](https://mods.factorio.com/).
- **You want only the CLI asset extractor:** read [packages/kit/README.md](packages/kit/README.md).
- **You are a coding agent:** read [AGENTS.md](AGENTS.md) instead.

## VS Code extension

Works in VS Code, Cursor, Windsurf, Antigravity, and VSCodium.

![Factorio Menu Designer live Lua editing and Style Selector in VS Code](apps/vscode/media/demo.gif)

1. Install the extension
   Search `echochamber.factorio-menu-designer` in Marketplace or Open VSX, or grab a `.vsix` from [Releases](https://github.com/echochamber/factorio-menu-designer/releases).
2. Open a menu file
   Open a `*.fui.lua` file (or `*.fui.html` / `*.fui.yaml`), or run New Factorio Menu, then press `Cmd+Alt+P` (`Ctrl+Alt+P`).
3. Load local Factorio art
   Click Extract Kit in the preview header. Wireframe mode works without Factorio installed.

![Full VS Code window with Explorer, Lua editor, Factorio 2.1.25 Live Preview, Style Selector, and control.lua](apps/vscode/media/vscode-full.gif)

> [!NOTE]
> Wireframe mode renders menus without a local Factorio install.

![Wireframe mode preview in VS Code without a local Factorio install](apps/vscode/media/wireframe.png)

## Browser workbench

Run the standalone workbench in Chromium from this repo.

```bash
pnpm install            # Install dependencies
pnpm build              # Build workspace packages
pnpm extract:examples   # Extract local Factorio assets into examples/out
pnpm dev:playground     # Start the Chromium workbench
```

1. Open the kit
   Click Open Kit and pick `examples/out`. Assets stay local in memory.
2. Watch a folder
   Click Watch Folder and pick `examples` to reload the preview and Lua output on save.

> [!NOTE]
> Wireframe mode works without an extracted kit. CLI extraction requires Node 22 or newer.

## Menu format and Lua output

Menus are `flib_gui`-style Lua tables (HTML and YAML also convert) that export to mod code.

- **control.lua:** Emits `M.build(parent)` as vanilla `parent.add` calls or `flib_gui.add` tables.
- **data.lua:** Emits `data.raw["gui-style"].default` entries for custom `styles`.
- **Validation:** Checks style properties, parent types, and sprite paths against Factorio schemas and `pack.json`.

Minimal menu with a custom style and sprite button.

```lua
return {
  styles = {
    card = { type = "frame_style", parent = "inside_shallow_frame" },
  },
  type = "frame", name = "market_win", direction = "vertical",
  caption = "Trade Offer",
  children = {
    { type = "sprite-button", sprite = "item/iron-plate", number = 50 },
    { type = "label", caption = "Iron plates" },
    {
      type = "button", name = "accept_btn",
      style = "confirm_button", caption = "Accept",
    },
  },
}
```

## Repo layout

Packages and apps in this monorepo.

| Directory | Role | Guide |
| --- | --- | --- |
| `packages/designer` | Lua, HTML, and YAML parser, validator, renderer, and emitters | [designer README](packages/designer/README.md) |
| `packages/kit` | Node 22+ CLI extracting local Factorio styles, fonts, and icons | [kit README](packages/kit/README.md) |
| `packages/editor-core` | Cursor AST helpers, formatters, offline docs, and diffs | [architecture](docs/architecture.md) |
| `packages/workbench-ui` | Live preview, pickers, and Lua 5.4 sandbox | [architecture](docs/architecture.md) |
| `apps/playground` | Standalone Chromium workbench with folder watching | [architecture](docs/architecture.md) |
| `apps/vscode` | VS Code extension and companion preview | [VS Code README](apps/vscode/README.md) |

- [Architecture](docs/architecture.md): Layer boundaries and guardrail scripts.
- [VS Code extension](docs/vscode-extension.md): Host isolation, webview CSP, and IPC.
- [AGENTS.md](AGENTS.md): Commands and rules for coding agents.

## License and game assets

[MIT licensed](LICENSE) code; zero Factorio game art is shipped in git or npm.

Not affiliated with Wube Software. Assets extracted locally remain Wube Software property under the Factorio Terms of Service; do not commit or redistribute them (enforced by `tools/checks/asset-guard.mjs`).

<!-- Built by noslop from README.noslop.json. Edit the plan, then run: readme build README.noslop.json -->
