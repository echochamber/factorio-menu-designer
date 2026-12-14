// Portable asset provider abstraction: wireframe fallback, VS Code/HTTP URI base provider, and safe URL/path guards.
import type { PackCatalog } from '@echochamber/factorio-menu-designer';
import { WIREFRAME_CATALOG } from '@factorio-menu-designer/editor-core';

export const MAX_PACK_FILE_BYTES = 25 * 1024 * 1024;

export const SAFE_ICON_URL_RE = /^(?:blob:|data:image\/|https?:\/\/|vscode-(?:webview-)?resource:|\.?\/)[^"\\()\r\n]*$/;

export interface PackManifestLite extends PackCatalog {
  made_from?: {
    game_version: string;
    mods: string[];
  };
}

export interface AssetProvider {
  readonly mode: 'wireframe' | 'local' | 'uri';
  readonly label: string;
  loadKitCss(): Promise<string>;
  /** Optional stylesheet URL for native <link rel="stylesheet"> loading (avoids holding kit.css in JS heap). */
  getKitCssHref?(): string | null;
  loadManifest(): Promise<PackManifestLite>;
  getIconUrl(spritePath: string): Promise<string | null>;
  dispose(): void;
}

const WIREFRAME_CSS = `
.frame { background: #313031; border: 2px solid #121212; box-shadow: inset 1px 1px 0 #555455, inset -1px -1px 0 #1f1e1f, 0 8px 24px rgb(0 0 0 / 0.65); padding: 10px; display: flex; flex-direction: column; gap: 8px; }
.inside_shallow_frame { background: #262526; border: 1px solid #161616; box-shadow: inset 0 1px 0 #3f3e3f, inset 0 -1px 0 #1b1a1b; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
.inside_deep_frame { background: #1c1b1c; border: 1px solid #101010; box-shadow: inset 0 2px 6px rgb(0 0 0 / 0.65); padding: 6px; display: flex; flex-direction: column; gap: 6px; }
.subheader_frame { background: #292829; border-bottom: 1px solid #121212; box-shadow: inset 0 1px 0 #424142; padding: 4px 8px; display: flex; align-items: center; gap: 6px; }
.flow, .horizontal_flow, .vertical_flow { display: flex; gap: 6px; align-items: center; }
.flow[data-direction=vertical], .vertical_flow { flex-direction: column; align-items: stretch; }
.table { display: grid; grid-template-columns: repeat(var(--fui-columns, 1), auto); gap: 4px; align-items: center; }
.scroll_pane { display: flex; flex-direction: column; gap: 6px; overflow: auto; }
.label, .caption_label { color: #ffe6c0; font-size: 14px; display: inline-flex; align-items: center; }
.heading_2_label { color: #ffe6c0; font-weight: 700; font-size: 15px; display: inline-flex; align-items: center; }
.button, .confirm_button, .red_button, .red_back_button, .back_button, .tool_button { font: inherit; font-weight: 700; font-size: 14px; padding: 4px 12px; border: 1px solid #141414; border-radius: 1px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; text-shadow: none; }
.button, .tool_button, .back_button { background: linear-gradient(#9b9a9b, #7d7c7d); color: #161616; box-shadow: inset 0 1px 0 #c7c7c7, inset 0 -1px 0 #5b5a5b; }
.button:hover, .button.hovered, .tool_button:hover, .tool_button.hovered, .back_button:hover { background: linear-gradient(#f0b04e, #d48924); color: #161616; box-shadow: inset 0 1px 0 #ffda8b, 0 0 6px rgb(232 155 45 / 0.45); }
.button:active, .tool_button:active, .back_button:active { background: linear-gradient(#ca801e, #e3982d); transform: translateY(1px); }
.confirm_button { background: linear-gradient(#64b84f, #468f34); color: #111b0e; box-shadow: inset 0 1px 0 #94db81, inset 0 -1px 0 #316923; }
.confirm_button:hover, .confirm_button.hovered { background: linear-gradient(#79cb64, #57a143); box-shadow: inset 0 1px 0 #aee99f, 0 0 6px rgb(116 196 92 / 0.45); }
.red_button, .red_back_button { background: linear-gradient(#d8524b, #a83732); color: #1e0a09; box-shadow: inset 0 1px 0 #ee817b, inset 0 -1px 0 #7a231f; }
.red_button:hover, .red_button.hovered, .red_back_button:hover, .red_back_button.hovered { background: linear-gradient(#eb6861, #bf423c); }
.slot_button, .yellow_slot_button { width: 40px; height: 40px; padding: 4px; background: #414041; border: 1px solid #171717; box-shadow: inset 1px 1px 2px rgb(0 0 0 / 0.65), inset -1px -1px 0 #585758; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.yellow_slot_button { background: #645136; border-color: #e89b2d; box-shadow: inset 0 0 0 1px #e89b2d, 0 0 5px rgb(232 155 45 / 0.45); }
.slot_button:hover, .slot_button.hovered { background: #645136; border-color: #e89b2d; box-shadow: inset 0 0 0 1px #e89b2d, 0 0 5px rgb(232 155 45 / 0.45); }
.progressbar { width: 100%; height: 14px; min-width: 120px; background: #151515; border: 1px solid #0d0d0d; box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.8); position: relative; }
.progressbar::after { content: ''; position: absolute; left: 1px; top: 1px; bottom: 1px; width: calc(var(--fui-value, 0) * (100% - 2px)); background: linear-gradient(#78c960, #468f32); box-shadow: inset 0 1px 0 #9ee38a; }
.tabbed_pane { display: flex; flex-direction: column; }
.fui-tabs { display: flex; gap: 3px; padding: 0 4px; }
.tab { background: linear-gradient(#6e6d6e, #535253); color: #ece9e2; border: 1px solid #161616; border-bottom: 0; padding: 6px 14px; font-weight: 700; cursor: pointer; box-shadow: inset 0 1px 0 #8a898a; }
.tab:hover { background: linear-gradient(#f0b04e, #d48924); color: #161616; }
.tab.selected { background: #262526; color: #ff9f1c; box-shadow: inset 0 1px 0 #454445; position: relative; z-index: 2; margin-bottom: -1px; padding-bottom: 7px; }
.fui-tab-content { background: #262526; border: 1px solid #161616; box-shadow: inset 0 1px 0 #3e3d3e; padding: 8px; position: relative; z-index: 1; }
.textbox { background: #7f7868; color: #161616; border: 1px solid #161616; border-radius: 1px; box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.55); padding: 4px 6px; font: inherit; font-weight: 600; font-size: 14px; min-width: 140px; }
.textbox:focus { background: #e3d6bc; color: #111; box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.45), 0 0 0 1px #e89b2d; outline: none; }
.checkbox, .radiobutton { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: #ffe6c0; cursor: pointer; user-select: none; }
.checkbox > .fui-check-box { width: 15px; height: 15px; background: #2d2c2d; border: 1px solid #121212; box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.75); border-radius: 1px; }
.checkbox:hover > .fui-check-box { border-color: #e89b2d; box-shadow: 0 0 4px rgb(232 155 45 / 0.45); }
.checkbox.selected > .fui-check-box { background: linear-gradient(#f2ae46, #d4841c); border-color: #161616; box-shadow: inset 0 1px 0 #ffd893; }
.checkbox.selected > .fui-check-box::after { content: ''; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px; border: solid #17120a; border-width: 0 2px 2px 0; transform: rotate(42deg); }
.radiobutton > .fui-check-box { width: 15px; height: 15px; background: #2d2c2d; border: 1px solid #121212; box-shadow: inset 0 1px 2px rgb(0 0 0 / 0.75); border-radius: 50%; }
.radiobutton.selected > .fui-check-box { background: linear-gradient(#f2ae46, #d4841c); }
.radiobutton.selected > .fui-check-box::after { content: ''; position: absolute; inset: 4px; border-radius: 50%; background: #17120a; }
.dropdown { position: relative; display: inline-flex; flex-direction: column; min-width: 140px; }
.dropdown > .fui-dropdown-btn { background: linear-gradient(#8a898a, #6c6b6c); color: #161616; font-weight: 700; font-size: 14px; padding: 4px 8px; border: 1px solid #141414; border-radius: 1px; box-shadow: inset 0 1px 0 #b7b6b7, inset 0 -1px 0 #4d4c4d; display: flex; align-items: center; justify-content: space-between; gap: 10px; cursor: pointer; }
.dropdown > .fui-dropdown-btn:hover { background: linear-gradient(#f0b04e, #d48924); box-shadow: inset 0 1px 0 #ffda8b, 0 0 5px rgb(232 155 45 / 0.4); }
.dropdown > .fui-dropdown-btn > .fui-dropdown-arrow { width: 0; height: 0; border-left: 5px solid transparent; border-right: 5px solid transparent; border-top: 6px solid #161616; flex-shrink: 0; }
.dropdown > .fui-dropdown-popup { background: #242324; border: 2px solid #111; box-shadow: 0 6px 18px rgb(0 0 0 / 0.75); border-radius: 0; display: flex; flex-direction: column; padding: 0; }
.dropdown > .fui-dropdown-popup > .fui-dropdown-opt { background: #2d2c2d; color: #ece9e2; border: 0; border-bottom: 1px solid #1b1a1b; padding: 5px 10px; text-align: left; font: inherit; font-weight: 600; font-size: 13px; cursor: pointer; border-radius: 0; }
.dropdown > .fui-dropdown-popup > .fui-dropdown-opt:last-child { border-bottom: 0; }
.dropdown > .fui-dropdown-popup > .fui-dropdown-opt:hover { background: linear-gradient(#f0b04e, #d48924); color: #161616; font-weight: 700; }
.dropdown > .fui-dropdown-popup > .fui-dropdown-opt.selected { background: linear-gradient(#e89b2d, #c87d1a); color: #161616; font-weight: 700; }
.slider { position: relative; display: inline-flex; align-items: center; min-width: 160px; height: 18px; }
.slider > .fui-slider-track { position: relative; flex: 1 1 auto; height: 8px; background: #141414; border: 1px solid #0b0b0b; box-shadow: inset 0 1px 3px rgb(0 0 0 / 0.85); cursor: pointer; touch-action: none; }
.slider > .fui-slider-track > .fui-slider-fill { position: absolute; left: 0; top: 0; bottom: 0; width: calc(10px + var(--fui-value, 0) * (100% - 20px)); background: linear-gradient(#f0b04e, #c87d1a); }
.slider > .fui-slider-track > .fui-slider-thumb { position: absolute; top: 50%; left: calc(10px + var(--fui-value, 0) * (100% - 20px)); transform: translate(-50%, -50%); width: 20px; height: 12px; background: linear-gradient(#a09f9f, #7a797a); border: 1px solid #141414; box-shadow: inset 0 1px 0 #cfcecf, 0 1px 3px rgb(0 0 0 / 0.65); pointer-events: auto; cursor: grab; touch-action: none; }
.slider:hover > .fui-slider-track > .fui-slider-thumb, .slider.clicked > .fui-slider-track > .fui-slider-thumb { background: linear-gradient(#f0b04e, #d48924); box-shadow: inset 0 1px 0 #ffda8b, 0 0 5px rgb(232 155 45 / 0.5); }
.slider.clicked > .fui-slider-track > .fui-slider-thumb { cursor: grabbing; }
.draggable_space, .draggable_space_header { align-self: stretch; min-width: 24px; min-height: 24px; background: repeating-linear-gradient(90deg, #1b1b1b 0 4px, #353535 4px 8px); opacity: 0.65; border-radius: 1px; }
.fui-line-h { width: 100%; height: 2px; background: #141414; box-shadow: 0 1px 0 #484748; margin: 4px 0; }
.fui-line-v { width: 2px; align-self: stretch; background: #141414; box-shadow: 1px 0 0 #484748; margin: 0 4px; }
.fui-icon { width: 28px; height: 28px; display: inline-block; background: radial-gradient(circle, #686868 0%, #3d3d3d 100%); border-radius: 3px; }
.fui-count { position: absolute; right: 3px; bottom: 2px; font-size: 11px; line-height: 1; font-weight: 700; color: #fff; text-shadow: -1px 0 #000, 1px 0 #000, 0 -1px #000, 0 1px #000, 1px 1px 1px #000; }
`;

const WIREFRAME_MANIFEST: PackManifestLite = WIREFRAME_CATALOG;

export function isSafeRelativeAssetPath(relPath: string): boolean {
  if (!relPath || relPath.startsWith('/') || relPath.includes('\\') || relPath.includes('\0')) return false;
  const parts = relPath.split('/');
  return parts.length > 0 && parts.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

export class WireframeFallbackProvider implements AssetProvider {
  readonly mode = 'wireframe' as const;
  readonly label = 'Wireframe fallback (open an extracted folder for real Factorio art)';

  async loadKitCss(): Promise<string> {
    return WIREFRAME_CSS;
  }

  async loadManifest(): Promise<PackManifestLite> {
    return WIREFRAME_MANIFEST;
  }

  async getIconUrl(): Promise<string | null> {
    return null;
  }

  dispose(): void {}
}

/**
 * Loads kit.css, pack.json, and sprite icons from any HTTP/HTTPS/webview resource base URI
 * (used by VS Code Webviews via webview.asWebviewUri and by local HTTP kit mounts).
 */
export class UriBaseAssetProvider implements AssetProvider {
  readonly mode = 'uri' as const;
  private manifest: PackManifestLite | null = null;
  private preloadedCss: string | null = null;
  private readonly normalizedBase: string;
  private readonly fetchFn: typeof fetch;

  constructor(
    baseUri: string,
    readonly label: string,
    fetchImpl?: typeof fetch,
    preloaded?: { kitCss?: string; manifest?: PackManifestLite },
  ) {
    this.normalizedBase = baseUri.replace(/\/+$/, '');
    this.fetchFn = fetchImpl ?? globalThis.fetch.bind(globalThis);
    if (preloaded?.manifest) this.manifest = preloaded.manifest;
    if (preloaded?.kitCss !== undefined) this.preloadedCss = preloaded.kitCss;
  }

  private resolveUrl(relPath: string): string {
    if (!isSafeRelativeAssetPath(relPath)) {
      throw new Error(`Unsafe asset path: ${relPath}`);
    }
    const encoded = relPath
      .split('/')
      .map((seg) => encodeURIComponent(seg).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29')))
      .join('/');
    return `${this.normalizedBase}/${encoded}`;
  }

  async loadManifest(): Promise<PackManifestLite> {
    if (this.manifest) return this.manifest;
    const res = await this.fetchFn(this.resolveUrl('pack.json'));
    if (!res.ok) throw new Error(`Failed to fetch pack.json (${res.status})`);
    const parsed = (await res.json()) as PackManifestLite;
    if (!parsed || typeof parsed !== 'object' || !parsed.icons) {
      throw new Error('Remote pack.json is invalid');
    }
    this.manifest = parsed;
    return parsed;
  }

  getKitCssHref(): string | null {
    if (this.preloadedCss !== null) return null;
    return this.resolveUrl('kit.css');
  }

  async loadKitCss(): Promise<string> {
    if (this.preloadedCss !== null) return this.preloadedCss;
    const res = await this.fetchFn(this.resolveUrl('kit.css'));
    if (!res.ok) throw new Error(`Failed to fetch kit.css (${res.status})`);
    return res.text();
  }

  async getIconUrl(spritePath: string): Promise<string | null> {
    const manifest = await this.loadManifest();
    const info = manifest.icons[spritePath];
    if (!info?.file || !isSafeRelativeAssetPath(info.file)) return null;
    const url = this.resolveUrl(info.file);
    return SAFE_ICON_URL_RE.test(url) ? url : null;
  }

  dispose(): void {
    this.manifest = null;
  }
}
