# When you need `@echochamber/factorio-menu-designer`

Use `@echochamber/factorio-menu-designer` when you want to parse constrained Factorio menu layouts (`HTML`, `YAML`, or `flib_gui` Lua DSL), validate `<fui-*>` trees and `<fui-style>` definitions against Factorio's `gui-style` schema, render HTML live previews compatible with `kit.css`, or emit `control.lua` and `data.lua`. If you need to extract `pack.json` and `kit.css` from a local Factorio install first, use [`@echochamber/factorio-menu-designer-kit`](../kit/README.md).

Zero Node or DOM globals: runs cleanly in Node, browsers, and VS Code Webviews.

## Example

```html
<fui-style name="market_card" type="frame_style" parent="inside_shallow_frame" padding="8" />

<fui-frame name="root" direction="vertical" caption="Market Offer">
  <fui-flow direction="horizontal" style="market_card">
    <fui-sprite-button sprite="item/iron-plate" number="50" />
    <fui-label>Iron plates</fui-label>
    <fui-button name="accept_btn" style="confirm_button">Accept</fui-button>
  </fui-flow>
</fui-frame>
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
