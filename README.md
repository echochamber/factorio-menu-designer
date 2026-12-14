# Factorio Menu Designer

Design Factorio 2.0 mod menus in flib_gui Lua (plus optional HTML and YAML), preview with local game art, and emit control.lua and data.lua.

Built for Factorio mod authors using either the VS Code extension or the standalone Chromium workbench.

- **You want to inspect GUIs live inside Factorio:** browse the [Factorio Mod Portal](https://mods.factorio.com/) for an in-game inspector.
- **You want only the CLI asset extractor:** read [packages/kit/README.md](packages/kit/README.md).
- **You are a coding agent:** read [AGENTS.md](AGENTS.md) instead.

## VS Code extension setup

Edit menu files natively in VS Code, Cursor, Windsurf, Antigravity, or VSCodium with live preview and pickers.

![Style Selector and Factorio Live Preview in VS Code](apps/vscode/media/preview.jpg)

1. Install the extension
   Search Factorio Menu Designer (`echochamber.factorio-menu-designer`) in Marketplace or Open VSX, or install a `.vsix` from [Releases](https://github.com/echochamber/factorio-menu-designer/releases).
2. Open a menu file and preview
   Open a `*.fui.lua` file (or optional `*.fui.html` / `*.fui.yaml`), or run New Factorio Menu, then press `Cmd+Alt+P` (`Ctrl+Alt+P`).
3. Extract local Factorio art
   Click Extract Kit in the preview header; wireframe mode works without a local Factorio install.

## Chromium workbench quick start

Install the workspace, extract styles from your local Factorio installation, and launch the browser workbench.

```bash
pnpm install            # Install workspace dependencies
pnpm check              # Build packages and run all checks
pnpm extract:examples   # Extract local Factorio assets into examples/out
pnpm dev:playground     # Start the Chromium browser workbench
```

1. Open the extracted kit
   In Chromium, click Open Kit and pick `examples/out`. Assets stay local in memory as Blob URLs.
2. Watch a prototypes folder
   Click Watch Folder and select `examples` to reload the live preview and Lua output on every save.

> [!NOTE]
> The workbench runs in wireframe mode without an extracted kit, and needs Node 22 or newer for CLI extraction.

## Workspace packages

Libraries and apps separate pure core logic, local extraction, portable preview UI, and host shells.

| Directory | Role | Guide |
| --- | --- | --- |
| `packages/designer` | Lua (default), HTML, and YAML parser, validator, preview renderer, and emitters | [designer README](packages/designer/README.md) |
| `packages/kit` | Node 22+ CLI extracting Factorio styles, fonts, and icons locally | [kit README](packages/kit/README.md) |
| `packages/editor-core` | Pure cursor AST tools, formatters, offline docs, diffs, and protocol | [architecture](docs/architecture.md) |
| `packages/workbench-ui` | Portable live preview, visual pickers, and Lua 5.4 sandbox | [architecture](docs/architecture.md) |
| `apps/playground` | Standalone Chromium workbench with CodeMirror 6 and folder watching | [architecture](docs/architecture.md) |
| `apps/vscode` | VS Code extension pairing native buffers with the companion preview | [VS Code README](apps/vscode/README.md) |

## How prototypes compile to Lua

Author menus in flib_gui Lua (with optional HTML and YAML conversion) using Factorio LuaGuiElement primitives, then export mod code.

- **control.lua output:** Emits `M.build(parent)` using vanilla `parent.add` calls or `flib_gui.add` tables.
- **data.lua output:** Emits `data.raw["gui-style"].default` entries for every custom `styles` block.
- **Schema validation:** Checks style properties, parent types, and sprite paths against Factorio schemas and `pack.json`.

A minimal Lua menu prototype with a custom style and sprite button.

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

## License and Factorio assets

Code in this repository uses the MIT License; extracted Factorio art remains local and unshipped.

Code in this repository is licensed under the MIT License in [LICENSE](LICENSE). Zero game art is shipped in git or npm packages, enforced by `tools/checks/asset-guard.mjs`.

Factorio Menu Designer is unaffiliated with Wube Software Ltd. Game graphics, icons, fonts, and style tables extracted locally remain Wube Software Ltd. property under Factorio Terms of Service; do not commit or redistribute them.

- [Architecture guide](docs/architecture.md): Layer boundaries, runtime purity walls, and guardrail scripts.
- [VS Code extension architecture](docs/vscode-extension.md): Extension host isolation, webview CSP, and IPC protocol.
- [Agent instructions](AGENTS.md): Commands and invariants for coding agents modifying this repo.

<!-- Built by noslop from README.noslop.json. Edit the plan, then run: readme build README.noslop.json -->
