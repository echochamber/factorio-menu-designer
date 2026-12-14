# When you need `@echochamber/factorio-menu-designer`

Use `@echochamber/factorio-menu-designer` when you want to parse constrained Factorio menu layouts (`flib_gui` Lua DSL by default, plus optional `HTML` and `YAML`), validate element trees and custom style definitions against Factorio's `gui-style` schema, render HTML live previews compatible with `kit.css`, or emit `control.lua` and `data.lua`. If you need to extract `pack.json` and `kit.css` from a local Factorio install first, use [`@echochamber/factorio-menu-designer-kit`](../kit/README.md).

Zero Node or DOM globals: runs cleanly in Node, browsers, and VS Code Webviews.

## Example

```lua
return {
  styles = {
    market_card = {
      type = "frame_style",
      parent = "inside_shallow_frame",
      padding = 8,
    },
  },
  type = "frame",
  name = "root",
  direction = "vertical",
  caption = "Market Offer",
  children = {
    {
      type = "flow",
      direction = "horizontal",
      style = "market_card",
      children = {
        { type = "sprite-button", sprite = "item/iron-plate", number = 50 },
        { type = "label", caption = "Iron plates" },
        { type = "button", name = "accept_btn", style = "confirm_button", caption = "Accept" },
      },
    },
  },
}
```

```ts
import {
  parseBlueprintAuto,
  validateBlueprint,
  emitControlLua,
  emitDataLua,
  renderPreviewHtml,
} from '@echochamber/factorio-menu-designer';
import { isKnown, TYPE_PROPERTIES } from '@echochamber/factorio-menu-designer/style-types';

const doc = parseBlueprintAuto(source);
const diagnostics = [...doc.diagnostics, ...validateBlueprint(doc, packManifest)];
const controlLua = emitControlLua(doc, { fnName: 'build', format: 'vanilla' });
const dataLua = emitDataLua(doc);
const { html, customCss } = renderPreviewHtml(doc, packManifest);
```

## Subpath Exports

- `@echochamber/factorio-menu-designer`: parser, multi-format serializers, validator, HTML preview renderer, Lua emitters, and re-exported style helpers.
- `@echochamber/factorio-menu-designer/style-types`: `KNOWN_GAME_VERSIONS`, `BASE_PROPERTIES`, `TYPE_PROPERTIES`, `SHORTHANDS`, `isKnown`, `isNestedStyle`, and `valueSchema`.

## License

MIT (see `LICENSE`).
