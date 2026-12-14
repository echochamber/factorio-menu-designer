# Factorio Menu Designer

Instructions for coding agents working in this repository. If you are a human looking to run the browser workbench, use the VS Code extension, or extract Factorio assets, read [README.md](README.md) instead.

This monorepo provides Factorio-constrained UI prototyping (`HTML`, `YAML`, and `flib_gui` Lua DSL), local asset extraction from a player's Factorio install, interactive `wasmoon` previewing, and `control.lua` / `data.lua` generation. Both the standalone Chromium workbench (`apps/playground`) and the VS Code extension (`apps/vscode`) share one portable workbench UI and editor-intelligence core.

Read [docs/architecture.md](docs/architecture.md) before adding packages, crossing layer boundaries, or moving modules. Read [docs/vscode-extension.md](docs/vscode-extension.md) before changing VS Code extension messaging or webview CSP.

## Layer Architecture

```text
Layer 3 (Host Shells)     apps/playground              apps/vscode/ext   apps/vscode/webview
                            │         │                      │                  │
                            │         └──────────┬───────────┼──────────┬───────┘
                            ▼                    ▼           ▼          ▼
Layer 2 (Portable UI)     packages/workbench-ui ◄────────────┴──────────┘ (webview only; ext never imports workbench-ui)
                            │         │
                            ▼         ▼
Layer 1 (Pure / CLI)      packages/editor-core         packages/kit
                          (Pure TS, ES2023 only)       (Node 22+ CLI asset extractor)
                            │                            │
                            └──────────┬─────────────────┘
                                       ▼
Layer 0 (Foundation)              packages/designer
                                  (@echochamber/factorio-menu-designer; Pure TS, ES2023 only)
```

## Commands

```sh
pnpm install                  # Install workspace dependencies
pnpm build                    # Build packages and apps in layer order
pnpm test                     # Run Vitest suites and node:test check/tarball tests
pnpm check:static             # Run static checks (DAG, cycles, env purity, asset guard)
pnpm check                    # Run full pre-push gate (static checks, build, hygiene, all tests)
pnpm dev:playground           # Start Vite dev server for apps/playground
pnpm build:vscode             # Build VS Code extension host, kit CLI, and webview bundles
```

## Workspace Map

| Path | Package / Purpose | Runtime | Guide |
| :--- | :--- | :--- | :--- |
| `packages/designer` | `@echochamber/factorio-menu-designer` | Pure ES2023 | [packages/designer/README.md](packages/designer/README.md) |
| `packages/kit` | `@echochamber/factorio-menu-designer-kit` | Node 22+ | [packages/kit/README.md](packages/kit/README.md) |
| `packages/editor-core` | `@factorio-menu-designer/editor-core` | Pure ES2023 | [docs/architecture.md](docs/architecture.md) |
| `packages/workbench-ui` | `@factorio-menu-designer/workbench-ui` | Portable DOM | [docs/architecture.md](docs/architecture.md) |
| `apps/playground` | `@factorio-menu-designer/playground` | Chromium DOM | [README.md](README.md) |
| `apps/vscode` | `@factorio-menu-designer/vscode` | Node + Webview | [apps/vscode/README.md](apps/vscode/README.md) |
| `tools/checks` | Static DAG, env purity, asset, and tarball checks | Node 22+ | [docs/architecture.md](docs/architecture.md) |
| `docs/` | Architecture and VS Code extension reference docs | Markdown | [docs/architecture.md](docs/architecture.md) |

Every workspace directory under `packages/*` and `apps/*` must be registered in `ZONES` inside [tools/checks/dep-graph.mjs](tools/checks/dep-graph.mjs) and listed in both this table and [docs/architecture.md](docs/architecture.md).

## Non-Negotiable Invariants

1. **Zero game art in git or npm:** `tools/checks/asset-guard.mjs` rejects `.png`, fonts, audio, `kit.css`, `icons.css`, and `pack.json` in tracked files and `pnpm pack` tarballs. Users extract Factorio art locally with `@echochamber/factorio-menu-designer-kit`.
2. **Directed acyclic layers:** Dependencies flow strictly downward per `ZONES` in `tools/checks/dep-graph.mjs`. `tools/checks/code-health.mjs` scans both runtime and `import type` edges with Tarjan cycle detection; upward imports and cycles fail CI.
3. **Publishable isolation:** Only `packages/designer` and `packages/kit` publish publicly to npm (`publishConfig.access = "public"`). Neither may depend on private `@factorio-menu-designer/*` packages, pin a private registry, or leak `workspace:*` or `../../` paths (`tools/checks/build-hygiene.mjs`, `tools/checks/verify-packed.test.mjs`).
4. **Environment purity walls (`tools/checks/env-purity.mjs`):**
   - `packages/designer` and `packages/editor-core` compile under `"lib": ["ES2023"], "types": []` and forbid Node built-ins, DOM globals, `@codemirror/*`, `wasmoon`, and `vscode`.
   - `packages/workbench-ui` and `apps/vscode/webview` stay host-agnostic: forbid `node:*`, `@codemirror/*`, `localStorage`, `sessionStorage`, `indexedDB`, `showDirectoryPicker`, `vscode`, and Vite `?url` suffixes. Use `WorkbenchHostBridge`, `WorkbenchStorageAdapter`, `AssetProvider`, and `setLuaWasmUrl`.
   - `packages/kit` and `apps/vscode/ext` forbid DOM globals. `apps/vscode/ext` never imports `packages/workbench-ui` or `packages/kit` directly.
5. **Playground storage compatibility:** Keep IndexedDB `DB_NAME = 'factorio-ui-playground'` and `localStorage` keys prefixed with `fui-playground:*` intact in `apps/playground` so saved folder handles, buffers, and checkpoints survive updates.
6. **Pre-push gate and human-only releases:** `.githooks/pre-push` runs `pnpm check` before every push. Never publish npm packages, publish `.vsix` bundles, or push release tags automatically.
7. **Writing rules:** Never use em dashes (`\u2014`) in Markdown docs, comments, UI copy, or commit messages (enforced across `.md` files by `tools/checks/docs-map.test.mjs`).
