# Factorio Menu Designer

Design Factorio 2.0 mod menus in Lua, preview them with your local game art, and export `control.lua` and `data.lua`.

For Factorio mod authors. Use the VS Code extension or run the browser workbench locally.

- **You want to inspect GUIs inside a running game:** look on the [Factorio Mod Portal](https://mods.factorio.com/).
- **You want only the CLI asset extractor:** read [packages/kit/README.md](packages/kit/README.md).
- **You are a coding agent:** read [AGENTS.md](AGENTS.md) instead.

## VS Code extension

Works in VS Code, Cursor, Windsurf, Antigravity, and VSCodium.

![Factorio Menu Designer in VS Code showing Quick Fix style picker, live Factorio 2.1.25 preview, and control.lua](apps/vscode/media/vscode-full.gif)

1. Install the extension
   Install from [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=echochamber.factorio-menu-designer), [Open VSX](https://open-vsx.org/extension/echochamber/factorio-menu-designer), or [Releases](https://github.com/echochamber/factorio-menu-designer/releases).
2. Open a menu file
   Open a `*.fui.lua` file (or `*.fui.html` / `*.fui.yaml`), or run New Factorio Menu, then press `Cmd+Alt+P` (`Ctrl+Alt+P`).
3. Load local Factorio art
   Click Extract Kit in the preview header.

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

![Wireframe mode preview in VS Code without a local Factorio install](apps/vscode/media/wireframe.png)

## Lua output

Exports `control.lua` (vanilla or `flib_gui`), `data.lua`, and validates against Factorio schemas.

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

## License

MIT License.

Code in this repository is [MIT licensed](LICENSE).

<!-- Built by noslop from README.noslop.json. Edit the plan, then run: readme build README.noslop.json -->
