# Factorio Menu Designer

Design Factorio 2.0 mod menus in HTML, YAML, or Lua, preview them with local game art, and emit `control.lua` and `data.lua`.

Built for Factorio mod authors using either the **VS Code extension** or the **standalone Chromium workbench** (plus reusable npm compiler and asset-extractor packages).

- **You want to inspect GUIs live inside Factorio:** browse the [Factorio Mod Portal](https://mods.factorio.com/) for an in-game inspector.
- **You want only the CLI asset extractor:** read [packages/kit/README.md](packages/kit/README.md).
- **You are a coding agent:** read [AGENTS.md](AGENTS.md) instead.

## VS Code extension setup

Edit `*.fui.html`, `*.fui.yaml`, and `*.fui.lua` files natively in VS Code with a live preview beside your editor, visual Style/Sprite/Font/Color pickers, interactive Lua 5.4 testing, and automatic Git `HEAD` diffs for generated Lua.

1. **Install the extension:**
   - **Marketplace / Open VSX:** Search for **Factorio Menu Designer** (`echochamber.factorio-menu-designer`) in VS Code, Cursor, Windsurf, or VSCodium.
   - **GitHub Releases (`.vsix`):** Download the latest `.vsix` from [Releases](https://github.com/echochamber/factorio-menu-designer/releases) and run `code --install-extension factorio-menu-designer-<version>.vsix`.
   - **From source:** Run `pnpm install && pnpm build`, then `code --extensionDevelopmentPath="$PWD/apps/vscode" "$PWD"`.
2. **Open a menu file and live preview:** Open any `*.fui.*` file (for example in `examples/`) or run **Factorio Menu Designer: New Factorio Menu**, then press `Cmd+Alt+P` (`Ctrl+Alt+P`).
3. **Extract your local Factorio art:** Click **Extract Kit** in the preview header (or run **Factorio Menu Designer: Extract Kit from Local Factorio**). Extracted assets stay in VS Code's local storage; without a local Factorio install, wireframe mode works out of the box.

Full shortcuts, settings, and release details live in [apps/vscode/README.md](apps/vscode/README.md).

## Chromium workbench quick start

Install the workspace, extract styles from your local Factorio installation, and launch the standalone browser workbench.

```bash
pnpm install            # Install workspace dependencies
pnpm check              # Build packages and run all checks
pnpm extract:examples   # Extract local Factorio assets into examples/out
pnpm dev:playground     # Start the Chromium browser workbench
```

1. **Open the extracted kit:** In Chromium, click **Open Kit** and pick `examples/out`. Assets stay local in memory as Blob URLs.
2. **Watch a prototypes folder:** Click **Watch Folder** and select `examples` to reload the live preview and Lua output on every save.

> [!NOTE]
> Both the VS Code extension and browser workbench run in wireframe mode without an extracted kit, and need Node 22 or newer for CLI extraction.

## Workspace packages

Libraries and apps separate pure core logic, local extraction, portable preview UI, and host shells.

| Directory | Role | Guide |
| --- | --- | --- |
| `packages/designer` | HTML, YAML, and Lua parser, validator, preview renderer, and emitters | [designer README](packages/designer/README.md) |
| `packages/kit` | Node 22+ CLI extracting Factorio styles, fonts, and icons locally | [kit README](packages/kit/README.md) |
| `packages/editor-core` | Pure cursor AST tools, formatters, offline docs, diffs, and protocol | [architecture](docs/architecture.md) |
| `packages/workbench-ui` | Portable live preview, visual pickers, and Lua 5.4 sandbox | [architecture](docs/architecture.md) |
| `apps/playground` | Standalone Chromium workbench with CodeMirror 6 and folder watching | [architecture](docs/architecture.md) |
| `apps/vscode` | VS Code extension pairing native buffers with the companion preview | [VS Code README](apps/vscode/README.md) |

## How prototypes compile to Lua

Author layouts with Factorio `LuaGuiElement` primitives and optional custom style tags, then export mod code.

- **`control.lua` output:** Emits `M.build(parent)` using vanilla `parent.add` calls or `flib_gui.add` tables.
- **`data.lua` output:** Emits `data.raw["gui-style"].default` entries for every custom `<fui-style>` tag.
- **Schema validation:** Checks style properties, parent types, and sprite paths against Factorio schemas and `pack.json`.

A minimal menu prototype with a custom style and sprite button:

```html
<fui-style name="card" type="frame_style" parent="inside_shallow_frame" />
<fui-frame name="market_win" direction="vertical" caption="Trade Offer">
  <fui-flow direction="horizontal" style="card">
    <fui-sprite-button sprite="item/iron-plate" number="50" />
    <fui-label>Iron plates</fui-label>
    <fui-button name="accept_btn" style="confirm_button">Accept</fui-button>
  </fui-flow>
</fui-frame>
```

## License and Factorio assets

Code in this repository is licensed under the MIT License in [LICENSE](LICENSE). Zero game art is shipped in git, npm packages, or `.vsix` bundles, enforced by `tools/checks/asset-guard.mjs`.

Factorio Menu Designer is unaffiliated with Wube Software Ltd. Game graphics, icons, fonts, and style tables extracted locally remain Wube Software Ltd. property under the Factorio Terms of Service; do not commit or redistribute them.

- [VS Code extension guide](apps/vscode/README.md): Install, shortcuts, settings, and Marketplace/Open VSX release workflow.
- [Architecture guide](docs/architecture.md): Layer boundaries, runtime purity walls, and guardrail scripts.
- [VS Code extension architecture](docs/vscode-extension.md): Extension host isolation, webview CSP, and IPC protocol.
- [Agent instructions](AGENTS.md): Commands and invariants for coding agents modifying this repo.
