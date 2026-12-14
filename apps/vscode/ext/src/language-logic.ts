// Pure language intelligence backing VS Code diagnostics, hover docs, completions, quick actions, formatting, and highlight spans.
import {
  ELEMENT_TYPES,
  parseBlueprintAuto,
  serializeBlueprint,
  validateBlueprint,
  type BlueprintDocument,
  type BlueprintFormat,
  type CustomStyleDef,
  type Diagnostic,
  type PackCatalog,
} from '@echochamber/factorio-menu-designer';
import {
  FACTORIO_FONTS,
  abbreviateIconPath,
  formatLua,
  formatMarkup,
  isStyleCompatibleWithSelection,
  lookupFactorioDoc,
  type FactorioDocEntry,
  type TextEditSpan,
} from '@factorio-menu-designer/editor-core';
import { inspectCursorContext } from './blueprint-files.js';

export interface CompletionDescriptor {
  label: string;
  detail: string;
  filterText?: string;
  insertText: string;
  sortText?: string;
  kind: 'style' | 'sprite' | 'enum' | 'font' | 'element';
  replaceFrom?: number;
  replaceTo?: number;
}

export type QuickActionDescriptor =
  | {
      kind: 'command';
      command:
        | 'factorioMenuDesigner.pickStyle'
        | 'factorioMenuDesigner.pickSprite'
        | 'factorioMenuDesigner.pickFont'
        | 'factorioMenuDesigner.pickColor'
        | 'factorioMenuDesigner.insertRichTextIcon';
      title: string;
      preferred?: boolean;
    }
  | {
      kind: 'edit';
      title: string;
      edit: TextEditSpan;
    }
  | {
      kind: 'convert';
      toFormat: BlueprintFormat;
      title: string;
    };

export interface TargetHighlightSpan {
  from: number;
  to: number;
  colorKind: 'style' | 'sprite';
}

export function computeDiagnostics(
  source: string,
  format: BlueprintFormat,
  manifest?: PackCatalog,
): { doc: BlueprintDocument; diagnostics: Diagnostic[] } {
  const doc = parseBlueprintAuto(source, format);
  return {
    doc,
    diagnostics: [...doc.diagnostics, ...validateBlueprint(doc, manifest)],
  };
}

export function computeHoverContent(source: string, offset: number): FactorioDocEntry | null {
  const pos = Math.max(0, Math.min(offset, source.length));
  const lineStart = source.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const lineEndRaw = source.indexOf('\n', pos);
  const lineEnd = lineEndRaw === -1 ? source.length : lineEndRaw;
  const text = source.slice(lineStart, lineEnd);
  const rel = pos - lineStart;

  let start = rel;
  let end = rel;
  while (start > 0 && /[a-zA-Z0-9_-]/.test(text[start - 1] ?? '')) start--;
  while (end < text.length && /[a-zA-Z0-9_-]/.test(text[end] ?? '')) end++;
  if (start === end) return null;

  return lookupFactorioDoc(text.slice(start, end));
}

function collectStylesList(
  manifest?: PackCatalog,
  customStyles: readonly CustomStyleDef[] = [],
): Array<{ name: string; type: string }> {
  const map = new Map<string, string>();
  for (const [name, info] of Object.entries(manifest?.styles ?? {})) {
    map.set(name, info.type);
  }
  for (const cs of customStyles) {
    if (cs.name && cs.type) map.set(cs.name, cs.type);
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([name, type]) => ({ name, type }));
}

interface CachedSpriteEntry {
  name: string;
  abbrev: string;
  detail: string;
  filterText: string;
}

const spriteEntriesCache = new WeakMap<PackCatalog, CachedSpriteEntry[]>();

function getSortedSpriteEntries(manifest: PackCatalog): CachedSpriteEntry[] {
  let cached = spriteEntriesCache.get(manifest);
  if (!cached) {
    cached = Object.entries(manifest.icons)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, info]) => {
        const abbrev = abbreviateIconPath(name);
        return {
          name,
          abbrev,
          detail: `${abbrev} (${info.w}x${info.h})`,
          filterText: `${abbrev} ${name}`,
        };
      });
    spriteEntriesCache.set(manifest, cached);
  }
  return cached;
}

function buildSpriteCompletions(
  manifest: PackCatalog,
  source: string,
  pos: number,
  lineEnd: number,
  partial: string,
): CompletionDescriptor[] {
  const replaceFrom = pos - partial.length;
  const afterMatch = /^[a-zA-Z0-9_/-]*/.exec(source.slice(pos, lineEnd));
  const replaceTo = pos + (afterMatch?.[0]?.length ?? 0);
  const needle = partial.toLowerCase();
  const entries = getSortedSpriteEntries(manifest);
  const out: CompletionDescriptor[] = [];
  for (const e of entries) {
    if (needle && !e.filterText.toLowerCase().includes(needle)) continue;
    out.push({
      kind: 'sprite',
      label: e.name,
      detail: e.detail,
      filterText: e.filterText,
      insertText: e.name,
      replaceFrom,
      replaceTo,
    });
  }
  return out;
}

export function computeCompletions(
  source: string,
  offset: number,
  format: BlueprintFormat,
  manifest: PackCatalog,
  customStyles: readonly CustomStyleDef[] = [],
): CompletionDescriptor[] {
  const pos = Math.max(0, Math.min(offset, source.length));
  const lineStart = source.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
  const lineEndRaw = source.indexOf('\n', pos);
  const lineEnd = lineEndRaw === -1 ? source.length : lineEndRaw;
  const lineBefore = source.slice(lineStart, pos);
  const ctx = inspectCursorContext(source, pos, format);

  const spriteAttrMatch = /(?:^|[\s,{])(?:hovered[-_]|clicked[-_])?sprite\s*[:=]\s*["']?([a-zA-Z0-9_/-]*)$/.exec(lineBefore);
  if (spriteAttrMatch) {
    return buildSpriteCompletions(manifest, source, pos, lineEnd, spriteAttrMatch[1] ?? '');
  }

  const richImgMatch = /\[img=([a-zA-Z0-9_/-]*)$/.exec(lineBefore);
  if (richImgMatch) {
    return buildSpriteCompletions(manifest, source, pos, lineEnd, richImgMatch[1] ?? '');
  }

  const styleAttrMatch = /(?:^|[\s,{])(?:style|parent)\s*[:=]\s*["']?([a-zA-Z0-9_-]*)$/.exec(lineBefore);
  if (styleAttrMatch) {
    const partial = styleAttrMatch[1] ?? '';
    const replaceFrom = pos - partial.length;
    const afterMatch = /^[a-zA-Z0-9_-]*/.exec(source.slice(pos, lineEnd));
    const replaceTo = pos + (afterMatch?.[0]?.length ?? 0);
    const parentType = ctx.selectedStyleDef?.styleType ?? null;
    const styles = collectStylesList(manifest, customStyles).filter((s) => {
      if (parentType) return s.type === parentType;
      if (ctx.selectedElement) return isStyleCompatibleWithSelection(ctx.selectedElement, s.type);
      return true;
    });
    return styles.map((s) => ({
      kind: 'style' as const,
      label: s.name,
      detail: s.type,
      insertText: s.name,
      replaceFrom,
      replaceTo,
    }));
  }

  if (format === 'html' && /\bfont\s*=\s*["']([^"']*)$/.test(lineBefore)) {
    const partial = (/\bfont\s*=\s*["']([^"']*)$/.exec(lineBefore)?.[1]) ?? '';
    const replaceFrom = pos - partial.length;
    return FACTORIO_FONTS.map((f) => ({
      kind: 'font' as const,
      label: f.name,
      detail: f.sampleSize,
      insertText: f.name,
      replaceFrom,
      replaceTo: pos,
    }));
  }

  if (ctx.enumProp && pos >= ctx.enumProp.valueStart && pos <= ctx.enumProp.valueEnd) {
    return ctx.enumProp.options.map((opt) => ({
      kind: 'enum' as const,
      label: opt,
      detail: `${ctx.enumProp!.attrName} value`,
      insertText: opt,
      replaceFrom: ctx.enumProp!.valueStart,
      replaceTo: ctx.enumProp!.valueEnd,
    }));
  }

  if (format === 'html') {
    const tagMatch = /<(fui-[a-z-]*)$/.exec(lineBefore);
    if (tagMatch) {
      const partial = tagMatch[1] ?? '';
      const replaceFrom = pos - partial.length;
      const tags = ['fui-style', ...ELEMENT_TYPES.map((t) => `fui-${t}`)];
      return tags.map((tag) => ({
        kind: 'element' as const,
        label: tag,
        detail: 'Factorio UI element',
        insertText: tag,
        replaceFrom,
        replaceTo: pos,
      }));
    }
  }

  return [];
}

export function computeQuickActions(
  source: string,
  offset: number,
  format: BlueprintFormat,
): QuickActionDescriptor[] {
  const ctx = inspectCursorContext(source, offset, format);
  const actions: QuickActionDescriptor[] = [];

  if (ctx.selectedElement) {
    actions.push({
      kind: 'command',
      command: 'factorioMenuDesigner.pickStyle',
      title: `Pick style for <${ctx.selectedElement.tag}>...`,
      preferred: true,
    });
  } else if (ctx.selectedStyleDef?.styleType) {
    actions.push({
      kind: 'command',
      command: 'factorioMenuDesigner.pickStyle',
      title: `Pick parent style (${ctx.selectedStyleDef.styleType})...`,
      preferred: true,
    });
  }

  if (ctx.extraSpriteAttr) {
    actions.push({
      kind: 'command',
      command: 'factorioMenuDesigner.pickSprite',
      title: `Pick ${ctx.extraSpriteAttr.attrName}...`,
    });
  } else if (ctx.selectedElement?.supportsSprite) {
    actions.push({
      kind: 'command',
      command: 'factorioMenuDesigner.pickSprite',
      title: `Pick sprite for <${ctx.selectedElement.tag}>...`,
    });
  } else if (ctx.richTextCtx) {
    actions.push({
      kind: 'command',
      command: 'factorioMenuDesigner.insertRichTextIcon',
      title: 'Insert rich-text [img=...] icon...',
    });
  }

  if (ctx.selectedStyleDef) {
    actions.push(
      {
        kind: 'command',
        command: 'factorioMenuDesigner.pickFont',
        title: 'Pick font for <fui-style>...',
      },
      {
        kind: 'command',
        command: 'factorioMenuDesigner.pickColor',
        title: `Pick ${ctx.selectedStyleDef.colorAttrName} RGB color...`,
      },
    );
  }

  if (ctx.enumProp && ctx.enumProp.options.length <= 6) {
    for (const opt of ctx.enumProp.options) {
      if (opt === ctx.enumProp.currentValue) continue;
      actions.push({
        kind: 'edit',
        title: `Set ${ctx.enumProp.attrName} = "${opt}"`,
        edit: {
          from: ctx.enumProp.valueStart,
          to: ctx.enumProp.valueEnd,
          insert: opt,
          nextCursor: ctx.enumProp.valueStart + opt.length,
          label: `Set ${ctx.enumProp.attrName}="${opt}"`,
        },
      });
    }
  }

  const allFormats: BlueprintFormat[] = ['html', 'yaml', 'lua'];
  for (const targetFmt of allFormats) {
    if (targetFmt === format) continue;
    actions.push({
      kind: 'convert',
      toFormat: targetFmt,
      title: `Convert to ${targetFmt.toUpperCase()}`,
    });
  }

  return actions;
}

export function computeFormattedDocument(
  source: string,
  format: BlueprintFormat,
): { ok: true; text: string } | { ok: false; error: string } {
  if (format === 'html') {
    return { ok: true, text: formatMarkup(source) };
  }
  if (format === 'yaml') {
    const parsed = parseBlueprintAuto(source, 'yaml');
    const err = parsed.diagnostics.find((d) => d.severity === 'error');
    if (err) return { ok: false, error: err.message };
    return { ok: true, text: serializeBlueprint(parsed, 'yaml') };
  }
  return { ok: true, text: formatLua(source) };
}

export function computeFormatConversion(
  source: string,
  fromFormat: BlueprintFormat,
  toFormat: BlueprintFormat,
): { ok: true; text: string } | { ok: false; error: string } {
  if (fromFormat === toFormat) {
    return computeFormattedDocument(source, toFormat);
  }
  const parsed = parseBlueprintAuto(source, fromFormat);
  const err = parsed.diagnostics.find((d) => d.severity === 'error');
  if (err) {
    return { ok: false, error: `Fix syntax errors first: ${err.message}` };
  }
  return { ok: true, text: serializeBlueprint(parsed, toFormat) };
}

export function computeTargetHighlightSpan(
  source: string,
  offset: number,
  format: BlueprintFormat,
  kind: 'style' | 'sprite' | 'font' | 'color' | null,
): TargetHighlightSpan | null {
  if (!kind) return null;
  const ctx = inspectCursorContext(source, offset, format);
  const colorKind: 'style' | 'sprite' = kind === 'sprite' ? 'sprite' : 'style';

  if (kind === 'sprite') {
    if (ctx.extraSpriteAttr && ctx.extraSpriteAttr.valueStart < ctx.extraSpriteAttr.valueEnd) {
      return {
        from: ctx.extraSpriteAttr.valueStart,
        to: ctx.extraSpriteAttr.valueEnd,
        colorKind: 'sprite',
      };
    }
    if (ctx.selectedElement?.spriteValueStart !== null && ctx.selectedElement?.spriteValueStart !== undefined && ctx.selectedElement.spriteValueEnd !== null) {
      if (ctx.selectedElement.spriteValueStart < ctx.selectedElement.spriteValueEnd) {
        return {
          from: ctx.selectedElement.spriteValueStart,
          to: ctx.selectedElement.spriteValueEnd,
          colorKind: 'sprite',
        };
      }
    }
    if (ctx.richTextCtx) {
      const from = Math.max(0, Math.min(ctx.richTextCtx.insertOffset, source.length));
      const lineStart = source.lastIndexOf('\n', Math.max(0, from - 1)) + 1;
      const lineEndRaw = source.indexOf('\n', from);
      return {
        from: lineStart,
        to: lineEndRaw === -1 ? source.length : lineEndRaw,
        colorKind: 'sprite',
      };
    }
  }

  if (ctx.selectedElement) {
    if (kind === 'style' && ctx.selectedElement.styleValueStart !== null && ctx.selectedElement.styleValueEnd !== null) {
      if (ctx.selectedElement.styleValueStart < ctx.selectedElement.styleValueEnd) {
        return {
          from: ctx.selectedElement.styleValueStart,
          to: ctx.selectedElement.styleValueEnd,
          colorKind: 'style',
        };
      }
    }
    return {
      from: ctx.selectedElement.highlightStart,
      to: ctx.selectedElement.highlightEnd,
      colorKind,
    };
  }

  if (ctx.selectedStyleDef) {
    return {
      from: ctx.selectedStyleDef.tagStart,
      to: Math.min(ctx.selectedStyleDef.tagStart + '<fui-style'.length, ctx.selectedStyleDef.tagEnd),
      colorKind: 'style',
    };
  }

  return null;
}
