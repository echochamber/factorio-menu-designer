# When you need `@echochamber/factorio-menu-designer-kit`

Use `@echochamber/factorio-menu-designer-kit` when you want to prototype Factorio UIs in a web browser before coding them in-game, using real styles, UI chrome, fonts, and icons extracted locally from your own Factorio installation. This package ships only the extractor and compiler code; it contains zero Factorio game art, so every user extracts assets locally from their own copy of the game.

## Prerequisites

- Node.js 22+
- A local Factorio installation (Steam or standalone on macOS, Linux, or Windows; override with `FACTORIO_BIN` and `FACTORIO_DATA` if installed in a custom path)

## Install

Install from npm as a dev dependency:

```sh
pnpm add -D @echochamber/factorio-menu-designer-kit
```

Or run directly inside a checkout of this repository after `pnpm install && pnpm build`:

```sh
pnpm --filter @echochamber/factorio-menu-designer-kit exec factorio-menu-designer --out ./examples/out
```

## Extract the UI kit locally

Run the CLI to extract Factorio's styles, fonts, UI chrome, and all icons into a gitignored folder (for example `./factorio-ui-kit`):

```sh
pnpm factorio-menu-designer --out ./factorio-ui-kit
```

Add the output and cache directories to your `.gitignore` so game art is never committed:

```gitignore
factorio-ui-kit/
.factorio-ui-kit-cache/
```

### What gets generated

- `kit.css`: Factorio's compiled `gui-style.default` CSS rules, UI chrome sprites, and TitilliumWeb fonts.
- `icons.css` and `icons/<category>/<name>.png`: all extracted icons as individual PNGs with `.fui-icon-<category>-<name>` CSS classes.
- `icons.html`: searchable local icon browser (click any icon to copy its CSS class).
- `pack.json`: manifest listing every extracted sprite, icon, font, and compiled style.
- `parity.json` and `parity.html`: style coverage report against Factorio's `gui-style` table.

### Common CLI options

```sh
# Extract only specific icon categories
pnpm factorio-menu-designer --out ./ui-kit --icon-categories item,fluid,virtual-signal,utility

# Extract a small explicit icon list inlined into kit.css (single-file mode for iframes)
pnpm factorio-menu-designer --out ./ui-kit --no-all-icons --icon item/iron-plate --icon utility/close --inline

# Include a local Factorio mod
pnpm factorio-menu-designer --out ./ui-kit --mod my-mod=./path/to/my-mod --prefix my_ui_

# Point to a non-standard Factorio binary
FACTORIO_BIN=/path/to/factorio pnpm factorio-menu-designer --out ./ui-kit
```

## Programmatic API

- `@echochamber/factorio-menu-designer-kit`: Node extractor, compiler, and pack pipeline (`runKit`, `findFactorio`, `runFactorioHeadless`, `discoverIcons`, `pack`, `compileKit`, `normaliseStyles`).
- `@echochamber/factorio-menu-designer-kit/style-types`: compatibility re-export of `@echochamber/factorio-menu-designer/style-types` (`KNOWN_GAME_VERSIONS`, `BASE_PROPERTIES`, `TYPE_PROPERTIES`, `SHORTHANDS`, `isKnown`, `isNestedStyle`, `valueSchema`).

## License & Factorio Assets

This code is licensed under the MIT License (see `LICENSE`). It is unaffiliated with Wube Software Ltd. Any game graphics, icons, fonts, and style tables extracted locally from Factorio remain the property of Wube Software Ltd. and are subject to Factorio's Terms of Service; do not commit or redistribute extracted game assets.
