// Stage 4: cuts the sprites the CSS uses and packs them into atlas.png, packs the icons into icons.png, and writes
// kit.css with everything inline (sprites, icons and fonts as data: URIs), for single-file HTML mockups or iframes
// that cannot load external files. A border-image cannot crop, so each cut sprite is its own data: URI in a custom
// property; atlas.png holds the same sprites for anything else that wants them, placed as pack.json says.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GamePath, StyleName } from './brand.js';
import { compareStrings, sha256 } from './json.js';
import { type Rgba, blank, copyRect, decodePng, encodePng, over, resize, tintImage } from './png.js';
import type { CompiledKit, ExtractManifest, ExtractSet, IconSpec, PackManifest, SpriteSpec } from './schemas.js';
import { type Files, KitError } from './stage.js';

/** A page written into the pack with kit.css inline: a gallery to compare with the game by eye. */
export interface PackPage {
  name: string;
  title: string;
  css?: string;
  body: string;
}

type Rect = { x: number; y: number; w: number; h: number };

/** The address of a style's sample in a page: `style-<name>`. */
export const sampleId = (style: string) => `style-${style}`;

/**
 * Gives a page's samples their addresses: the first element whose classes name a style, of each style, gets the id
 * `style-<name>` (one id an element, for its first style not given one yet; an element with an id keeps it). Returns
 * the body with them and which styles got one.
 */
export function anchorSamples(body: string, styles: ReadonlySet<string>): { body: string; anchored: string[] } {
  const anchored = new Set<string>();
  const out = body.replace(/<([a-zA-Z][\w-]*)(\s[^>]*?)?>/g, (tag, name: string, attrs: string | undefined) => {
    if (!attrs || /\sid\s*=/.test(attrs)) return tag;
    const cls = /\sclass\s*=\s*"([^"]*)"/.exec(attrs);
    if (!cls) return tag;
    const style = cls[1]!.split(/\s+/).find((t) => styles.has(t) && !anchored.has(t));
    if (!style) return tag;
    anchored.add(style);
    return `<${name} id="${sampleId(style)}"${attrs}>`;
  });
  return { body: out, anchored: [...anchored].sort(compareStrings) };
}

/** Places `sizes` on a sheet in a fixed order (tallest first, then by id): rows left to right, at most `width` wide. */
export function shelfPack(sizes: Record<string, { w: number; h: number }>, width: number, gap = 1): { rects: Record<string, Rect>; w: number; h: number } {
  const ids = Object.keys(sizes).sort((a, b) => sizes[b]!.h - sizes[a]!.h || compareStrings(a, b));
  const rects: Record<string, Rect> = {};
  let x = 0;
  let y = 0;
  let rowH = 0;
  let maxW = 0;
  for (const id of ids) {
    const { w, h } = sizes[id]!;
    if (x > 0 && x + w > width) { x = 0; y += rowH + gap; rowH = 0; }
    rects[id] = { x, y, w, h };
    x += w + gap;
    rowH = Math.max(rowH, h);
    maxW = Math.max(maxW, x - gap);
  }
  return { rects, w: Math.max(1, maxW), h: Math.max(1, y + rowH) };
}

export class SheetCache {
  private readonly cache = new Map<string, Rgba>();
  constructor(private readonly extractDir: string, private readonly manifest: ExtractManifest) {}
  get(file: string): Rgba {
    let img = this.cache.get(file);
    if (!img) {
      const entry = this.manifest.files[file];
      if (!entry) throw new KitError(`${file} was not extracted; run extract again`);
      img = decodePng(readFileSync(join(this.extractDir, entry.path)));
      this.cache.set(file, img);
    }
    return img;
  }
  bytes(file: string): Uint8Array {
    const entry = this.manifest.files[file];
    if (!entry) throw new KitError(`${file} was not extracted; run extract again`);
    return readFileSync(join(this.extractDir, entry.path));
  }
}

/** Cuts a sprite: its 3 by 3 parts laid out edge to edge, tinted, with the sprite it is merged with drawn over it. */
export function cutSprite(spec: SpriteSpec, sprites: Record<string, SpriteSpec>, sheets: SheetCache): Rgba {
  const p = spec.parts;
  const colW = [0, 1, 2].map((c) => Math.max(0, ...[0, 1, 2].map((r) => p[r * 3 + c]?.w ?? 0)));
  const rowH = [0, 1, 2].map((r) => Math.max(0, ...[0, 1, 2].map((c) => p[r * 3 + c]?.h ?? 0)));
  const img = blank(Math.max(1, colW[0]! + colW[1]! + colW[2]!), Math.max(1, rowH[0]! + rowH[1]! + rowH[2]!));
  const sheet = sheets.get(spec.file);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const part = p[r * 3 + c];
      if (!part) continue;
      const dx = colW.slice(0, c).reduce((a, b) => a + b, 0);
      const dy = rowH.slice(0, r).reduce((a, b) => a + b, 0);
      const tw = colW[c]!;
      const th = rowH[r]!;
      const drawW = part.w === 1 && tw > 1 ? tw : Math.min(part.w, tw);
      const drawH = part.h === 1 && th > 1 ? th : Math.min(part.h, th);
      const ox = c === 0 ? 0 : c === 2 ? tw - drawW : Math.floor((tw - drawW) / 2);
      const oy = r === 0 ? 0 : r === 2 ? th - drawH : Math.floor((th - drawH) / 2);
      if (drawW === part.w && drawH === part.h) {
        copyRect(sheet, part.x, part.y, part.w, part.h, img, dx + ox, dy + oy);
      } else {
        const cell = blank(part.w, part.h);
        copyRect(sheet, part.x, part.y, part.w, part.h, cell, 0, 0);
        const resized = resize(cell, drawW, drawH);
        copyRect(resized, 0, 0, drawW, drawH, img, dx + ox, dy + oy);
      }
    }
  }
  tintImage(img, spec.tint);
  if (spec.over) {
    const top = sprites[spec.over];
    if (!top) throw new KitError(`sprite ${spec.over} is missing from the compiled kit`);
    const t = cutSprite(top, sprites, sheets);
    if (t.width === img.width && t.height === img.height) over(img, t);
  }
  return img;
}

function overAt(bottom: Rgba, top: Rgba, dx: number, dy: number): void {
  const b = bottom.data;
  const t = top.data;
  for (let y = 0; y < top.height; y++) {
    const oy = dy + y;
    if (oy < 0 || oy >= bottom.height) continue;
    for (let x = 0; x < top.width; x++) {
      const ox = dx + x;
      if (ox < 0 || ox >= bottom.width) continue;
      const ti = (y * top.width + x) * 4;
      const bi = (oy * bottom.width + ox) * 4;
      const ta = t[ti + 3]! / 255;
      if (ta === 0) continue;
      const ba = b[bi + 3]! / 255;
      const a = ta + ba * (1 - ta);
      for (let c = 0; c < 3; c++) b[bi + c] = Math.round((t[ti + c]! * ta + b[bi + c]! * ba * (1 - ta)) / a);
      b[bi + 3] = Math.round(a * 255);
    }
  }
}

function drawIcon(spec: IconSpec, sheets: SheetCache): Rgba {
  const first = spec.layers[0]!;
  const baseW = first.size;
  const baseH = first.height ?? first.size;
  const out = blank(baseW, baseH);
  for (const l of spec.layers) {
    const lw = l.size;
    const lh = l.height ?? l.size;
    const cut = blank(lw, lh);
    copyRect(sheets.get(l.file), l.position?.[0] ?? 0, l.position?.[1] ?? 0, lw, lh, cut, 0, 0);
    if (l.tint) tintImage(cut, l.tint);
    if (l.invert) for (let i = 0; i < cut.data.length; i += 4) for (let c = 0; c < 3; c++) cut.data[i + c] = 255 - cut.data[i + c]!;
    if (l.scale !== undefined || l.shift !== undefined) {
      const dw = Math.max(1, Math.round(l.scale !== undefined ? lw * l.scale * (baseW / 32) : baseW));
      const dh = Math.max(1, Math.round(l.scale !== undefined ? lh * l.scale * (baseH / 32) : baseH));
      const sx = Math.round((l.shift?.[0] ?? 0) * (baseW / 32));
      const sy = Math.round((l.shift?.[1] ?? 0) * (baseH / 32));
      const dx = Math.round((baseW - dw) / 2 + sx);
      const dy = Math.round((baseH - dh) / 2 + sy);
      overAt(out, resize(cut, dw, dh), dx, dy);
    } else {
      over(out, resize(cut, baseW, baseH));
    }
  }
  return out;
}

const dataUri = (mime: string, bytes: Uint8Array) => `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
/** A class name from a sprite path: `item/iron-plate` gives `fui-icon-item-iron-plate`. */
export const iconClass = (path: string) => `fui-icon-${path.replace(/[^a-zA-Z0-9_-]+/g, '-')}`;
const pct = (n: number) => `${Math.round(n * 10000) / 10000}%`;
const safeIconRelPath = (iconPath: string) =>
  `icons/${iconPath.split('/').filter((s) => s && s !== '.' && s !== '..').map((s) => s.replace(/[^a-zA-Z0-9._-]+/g, '_')).join('/')}.png`;

export type IconMode = 'inline' | 'external';

export interface PackInput {
  compiled: CompiledKit;
  extract: ExtractManifest;
  extractDir: string;
  ours: ExtractSet;
  pages: PackPage[];
  iconMode?: IconMode;
}

function renderIconsPage(icons: PackManifest['icons'], version: string): string {
  const entries = Object.entries(icons).map(([name, info]) => ({
    name,
    category: name.includes('/') ? name.split('/')[0]! : 'sprite',
    cls: info.class,
    file: info.file ?? '',
    w: info.w,
    h: info.h,
  }));
  const categories = [...new Set(entries.map((e) => e.category))].sort(compareStrings);
  const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const dataJson = JSON.stringify(entries).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Factorio UI Kit Icons (${escHtml(version)})</title>
<link rel="stylesheet" href="./kit.css">
<link rel="stylesheet" href="./icons.css">
<style>
  body { margin: 0; padding: 16px; background: #1e1e1e; color: #e8e8e8; font-family: "fui-default", sans-serif; }
  .bar { position: sticky; top: 0; z-index: 10; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; padding: 10px 12px; background: #2b2b2b; border: 1px solid #444; margin-bottom: 12px; }
  .bar input, .bar select { background: #1b1b1b; color: #fff; border: 1px solid #555; padding: 6px 10px; font-size: 14px; }
  .bar input { flex: 1; min-width: 220px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
  .tile { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 8px 6px; background: #2a2a2a; border: 1px solid #3a3a3a; cursor: pointer; text-align: center; }
  .tile:hover { border-color: #ff9f1c; background: #333; }
  .tile img { width: 48px; height: 48px; object-fit: contain; image-rendering: auto; }
  .tile code { font-size: 11px; word-break: break-all; color: #ccc; }
  .toast { position: fixed; bottom: 16px; right: 16px; background: #ff9f1c; color: #111; padding: 8px 14px; font-weight: bold; display: none; }
</style></head>
<body>
<div class="bar">
  <input id="q" type="search" placeholder="Filter ${entries.length} icons (click any tile to copy class)...">
  <select id="cat"><option value="">All categories (${entries.length})</option>${categories.map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('')}</select>
  <span id="count"></span>
</div>
<div id="grid" class="grid"></div>
<div id="toast" class="toast"></div>
<script>
const ITEMS = ${dataJson};
const q = document.getElementById('q');
const cat = document.getElementById('cat');
const grid = document.getElementById('grid');
const count = document.getElementById('count');
const toast = document.getElementById('toast');
let timer;
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function showToast(msg) { toast.textContent = msg; toast.style.display = 'block'; clearTimeout(timer); timer = setTimeout(() => toast.style.display = 'none', 1400); }
function render() {
  const term = q.value.trim().toLowerCase();
  const c = cat.value;
  const shown = ITEMS.filter((it) => (!c || it.category === c) && (!term || it.name.toLowerCase().includes(term) || it.cls.toLowerCase().includes(term)));
  count.textContent = shown.length + ' / ' + ITEMS.length;
  grid.innerHTML = shown.slice(0, 600).map((it) =>
    '<div class="tile" data-cls="' + esc(it.cls) + '" title="' + esc(it.name) + ' (' + esc(it.w) + 'x' + esc(it.h) + ')">' +
    '<img loading="lazy" src="./' + esc(it.file) + '" alt="' + esc(it.name) + '">' +
    '<code>' + esc(it.name) + '</code></div>'
  ).join('') + (shown.length > 600 ? '<div class="tile"><code>+' + (shown.length - 600) + ' more (filter to narrow)</code></div>' : '');
}
grid.addEventListener('click', (e) => {
  const tile = e.target.closest('.tile[data-cls]');
  if (!tile) return;
  const cls = tile.getAttribute('data-cls');
  navigator.clipboard?.writeText(cls);
  showToast('Copied: ' + cls);
});
q.addEventListener('input', render);
cat.addEventListener('change', render);
render();
</script>
</body></html>
`;
}

export function pack(input: PackInput): { files: Files; parts: Omit<PackManifest, 'schema' | 'made_from' | 'key' | 'files'> } {
  const { compiled, extract } = input;
  const iconMode: IconMode = input.iconMode ?? 'inline';
  const sheets = new SheetCache(input.extractDir, extract);
  const files: Files = new Map();

  // Sprites: cut, packed into the atlas, and inline in kit.css.
  const spriteIds = Object.keys(compiled.sprites).sort(compareStrings);
  const cut: Record<string, Rgba> = {};
  for (const id of spriteIds) cut[id] = cutSprite(compiled.sprites[id]!, compiled.sprites, sheets);
  const atlasLayout = shelfPack(Object.fromEntries(spriteIds.map((id) => [id, { w: cut[id]!.width, h: cut[id]!.height }])), 512);
  const atlas = blank(atlasLayout.w, atlasLayout.h);
  for (const id of spriteIds) {
    const r = atlasLayout.rects[id]!;
    copyRect(cut[id]!, 0, 0, r.w, r.h, atlas, r.x, r.y);
  }
  files.set('atlas.png', encodePng(atlas));

  // Fonts: the families the CSS names, from the files the game uses for English.
  const fonts: PackManifest['fonts'] = {};
  const faceCss: string[] = [];
  for (const family of Object.keys(compiled.font_faces).sort(compareStrings)) {
    const file = extract.families[family];
    if (!file) throw new KitError(`font family ${family} has no file in the locale's font table`);
    const bytes = sheets.bytes(file);
    const face = compiled.font_faces[family]!;
    fonts[family] = { file: file as GamePath, face, bytes: bytes.length };
    faceCss.push(`@font-face{font-family:"${face}";src:url(${dataUri('font/ttf', bytes)}) format("truetype");font-weight:normal;font-style:normal}`);
  }

  const vars = spriteIds.map((id) => `--fui-s-${id}:url(${dataUri('image/png', encodePng(cut[id]!))})`);
  const iconNames = Object.keys(input.ours.icons).sort(compareStrings);
  const iconImgs: Record<string, Rgba> = {};
  for (const n of iconNames) iconImgs[n] = drawIcon(input.ours.icons[n]!, sheets);

  const baseIconCss = [
    '.fui-icon{display:block;flex-shrink:0;width:32px;height:32px;background-repeat:no-repeat;background-position:center;background-size:contain}',
    '.fui-count{position:absolute;right:3px;bottom:2px;line-height:1;pointer-events:none;color:#fff;font-weight:700;font-size:11px;text-shadow:-1px 0 #000,1px 0 #000,0 -1px #000,0 1px #000,1px 1px 1px #000}',
  ];
  const countFont = compiled.font_faces['default-bold'];
  if (countFont) baseIconCss.push(`.fui-count{font-family:"${countFont}"}`);

  const icons: PackManifest['icons'] = {};
  const kitIconCss: string[] = [...baseIconCss];

  if (iconMode === 'external') {
    const externalCss = [
      `/* factorio-ui-kit ${extract.made_from.game_version} icons (${iconNames.length}): generated from your local Factorio install. */`,
      ...baseIconCss,
    ];
    for (const n of iconNames) {
      const img = iconImgs[n]!;
      const cls = iconClass(n);
      const rel = safeIconRelPath(n);
      files.set(rel, encodePng(img));
      icons[n] = { x: 0, y: 0, w: img.width, h: img.height, class: cls, file: rel };
      externalCss.push(`.${cls}{background-image:url("./${rel}");background-size:contain;background-position:center}`);
    }
    files.set('icons.css', externalCss.join('\n'));
    files.set('icons.html', renderIconsPage(icons, extract.made_from.game_version));
  } else {
    const iconLayout = shelfPack(Object.fromEntries(iconNames.map((n) => [n, { w: iconImgs[n]!.width, h: iconImgs[n]!.height }])), 1024);
    const iconSheet = blank(iconLayout.w, iconLayout.h);
    for (const n of iconNames) {
      const r = iconLayout.rects[n]!;
      copyRect(iconImgs[n]!, 0, 0, r.w, r.h, iconSheet, r.x, r.y);
    }
    const iconsPng = encodePng(iconSheet);
    files.set('icons.png', iconsPng);
    vars.push(`--fui-icons:url(${dataUri('image/png', iconsPng)})`);
    for (const n of iconNames) {
      const r = iconLayout.rects[n]!;
      const cls = iconClass(n);
      icons[n] = { ...r, class: cls };
      const W = iconLayout.w;
      const H = iconLayout.h;
      // The sheet is set per icon, so an icon not in the pack draws nothing rather than another icon.
      kitIconCss.push(`.${cls}{background-image:var(--fui-icons);background-size:${pct((W / r.w) * 100)} ${pct((H / r.h) * 100)};background-position:${pct(W === r.w ? 0 : (r.x / (W - r.w)) * 100)} ${pct(H === r.h ? 0 : (r.y / (H - r.h)) * 100)}}`);
    }
  }

  const css = [
    `/* factorio-ui-kit ${extract.made_from.game_version}: generated from your local Factorio install, do not redistribute game art. */`,
    `:root{${vars.join(';')}}`,
    ...faceCss,
    ...kitIconCss,
    compiled.css,
  ].join('\n');
  files.set('kit.css', css);

  const styles = new Set(Object.keys(compiled.classes));
  for (const page of [...input.pages].sort((a, b) => compareStrings(a.name, b.name))) {
    const { body } = anchorSamples(page.body, styles);
    files.set(page.name, `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${page.title}</title>\n<style>\n${css}\n${page.css ?? ''}\n</style></head>\n<body>\n${body}\n</body></html>\n`);
  }

  const stylesMeta: NonNullable<PackManifest['styles']> = {};
  for (const name of Object.keys(compiled.classes).sort(compareStrings)) {
    const cls = compiled.classes[name as StyleName]!;
    stylesMeta[name] = { type: cls.type, status: cls.status };
  }

  return {
    files,
    parts: {
      sprites: atlasLayout.rects,
      icons,
      fonts,
      styles: stylesMeta,
    },
  };
}

/** Each file's hash and size, for the manifest. */
export function describeFiles(files: Files): PackManifest['files'] {
  const out: Record<string, { sha256: ReturnType<typeof sha256>; bytes: number }> = {};
  for (const name of [...files.keys()].sort(compareStrings)) {
    const data = files.get(name)!;
    const bytes = typeof data === 'string' ? Buffer.from(data) : data;
    out[name] = { sha256: sha256(bytes), bytes: bytes.length };
  }
  return out;
}
