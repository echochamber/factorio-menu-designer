// Pure path and cursor helpers for recognizing *.fui.* / @fui-blueprint documents and sibling *.preview.lua files.
import { detectBlueprintFormat, type BlueprintFormat } from '@echochamber/factorio-menu-designer';
import {
  findElementAtCursor,
  findEnumPropAtCursor,
  findExtraSpriteAttrAtCursor,
  findRichTextCursorContext,
  findStyleDefAtCursor,
  type EnumPropAtCursor,
  type ExtraSpriteAttrAtCursor,
  type RichTextCursorContext,
  type SelectedElement,
  type StyleDefAtCursor,
} from '@factorio-menu-designer/editor-core';

const FUI_EXT_RE = /\.fui\.(html|yaml|yml|lua)$/i;
const CANDIDATE_EXT_RE = /\.(html|htm|yaml|yml|lua)$/i;
const PREVIEW_LUA_RE = /\.preview\.lua$/i;
const STRIP_BLUEPRINT_EXT_RE = /(?:\.fui)?\.(html|htm|yaml|yml|lua)$/i;
const STRIP_PREVIEW_EXT_RE = /\.preview\.lua$/i;

export interface CursorInspection {
  selectedElement: SelectedElement | null;
  selectedStyleDef: StyleDefAtCursor | null;
  enumProp: EnumPropAtCursor | null;
  extraSpriteAttr: ExtraSpriteAttrAtCursor | null;
  richTextCtx: RichTextCursorContext | null;
}

export function isPreviewLuaFileName(filePath: string): boolean {
  return PREVIEW_LUA_RE.test(filePath);
}

export function isBlueprintFileName(filePath: string): boolean {
  return FUI_EXT_RE.test(filePath);
}

export function hasBlueprintHeaderMarker(text: string): boolean {
  const firstLines = text.split(/\r?\n/, 5);
  return firstLines.some((line) => line.includes('@fui-menu') || line.includes('@fui-blueprint'));
}

export function isBlueprintText(filePath: string, text: string): boolean {
  if (isPreviewLuaFileName(filePath)) return false;
  if (isBlueprintFileName(filePath)) return true;
  if (!CANDIDATE_EXT_RE.test(filePath)) return false;
  return hasBlueprintHeaderMarker(text);
}

export function blueprintFormatForFile(filePath: string, text = ''): BlueprintFormat {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml';
  if (lower.endsWith('.lua')) return 'lua';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  return detectBlueprintFormat(text);
}

export function previewLuaPathForBlueprint(filePath: string): string | null {
  if (!STRIP_BLUEPRINT_EXT_RE.test(filePath) || isPreviewLuaFileName(filePath)) return null;
  return filePath.replace(STRIP_BLUEPRINT_EXT_RE, '.preview.lua');
}

export function findBlueprintForPreviewLua(
  previewPath: string,
  fileExists: (candidate: string) => boolean,
): string | null {
  if (!isPreviewLuaFileName(previewPath)) return null;
  const stem = previewPath.replace(STRIP_PREVIEW_EXT_RE, '');
  const candidates = [
    `${stem}.fui.lua`,
    `${stem}.fui.html`,
    `${stem}.fui.yaml`,
    `${stem}.fui.yml`,
    `${stem}.lua`,
    `${stem}.html`,
    `${stem}.yaml`,
    `${stem}.yml`,
  ];
  for (const cand of candidates) {
    if (fileExists(cand)) return cand;
  }
  return null;
}

export function blueprintFilePathWithExtension(filePath: string, nextFormat: BlueprintFormat): string {
  const ext = nextFormat === 'yaml' ? 'fui.yaml' : nextFormat === 'lua' ? 'fui.lua' : 'fui.html';
  if (STRIP_BLUEPRINT_EXT_RE.test(filePath)) {
    return filePath.replace(STRIP_BLUEPRINT_EXT_RE, `.${ext}`);
  }
  return `${filePath}.${ext}`;
}

export function inspectCursorContext(
  source: string,
  cursorOffset: number,
  format: BlueprintFormat,
): CursorInspection {
  return {
    selectedElement: findElementAtCursor(source, cursorOffset, format),
    selectedStyleDef: format === 'html' ? findStyleDefAtCursor(source, cursorOffset) : null,
    enumProp: findEnumPropAtCursor(source, cursorOffset, format),
    extraSpriteAttr: findExtraSpriteAttrAtCursor(source, cursorOffset),
    richTextCtx: findRichTextCursorContext(source, cursorOffset),
  };
}
