// Typed Host <-> Workbench contracts shared between apps/playground (in-process) and apps/vscode (postMessage).
import type { BlueprintFormat, PackCatalog } from '@echochamber/factorio-menu-designer';
import type {
  ExtraSpriteAttrAtCursor,
  RichTextCursorContext,
  SelectedElement,
  StyleDefAtCursor,
} from './picker-utils.js';

export interface WorkbenchStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class MemoryStorageAdapter implements WorkbenchStorageAdapter {
  private readonly store = new Map<string, string>();

  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }
}

export interface AnchorRectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface TextEditSpan {
  from: number;
  to: number;
  insert: string;
  nextCursor?: number;
  label?: string;
}

export type PickerOpenMode =
  | 'style'
  | 'style-parent'
  | 'sprite'
  | 'extra-sprite'
  | 'rich-text-icon'
  | 'font'
  | 'color';

export type PickerOpenRequest =
  | {
      mode: 'style';
      selectedElement: SelectedElement;
      anchorRect: AnchorRectLike | null;
    }
  | {
      mode: 'style-parent';
      styleDef: StyleDefAtCursor;
      anchorRect: AnchorRectLike | null;
    }
  | {
      mode: 'sprite';
      selectedElement: SelectedElement;
      inFileSprites: string[];
      anchorRect: AnchorRectLike | null;
    }
  | {
      mode: 'extra-sprite';
      selectedElement: SelectedElement | null;
      extraAttr: ExtraSpriteAttrAtCursor;
      inFileSprites: string[];
      anchorRect: AnchorRectLike | null;
    }
  | {
      mode: 'rich-text-icon';
      selectedElement: SelectedElement | null;
      richText: RichTextCursorContext;
      inFileSprites: string[];
      anchorRect: AnchorRectLike | null;
    }
  | {
      mode: 'font';
      styleDef: StyleDefAtCursor;
      anchorRect: AnchorRectLike | null;
    }
  | {
      mode: 'color';
      styleDef: StyleDefAtCursor;
      anchorRect: AnchorRectLike | null;
    };

export interface PickerSourceSnippetLine {
  line: number;
  text: string;
}

export interface PickerSourceSnippet {
  line: number;
  text: string;
  beforeLine?: PickerSourceSnippetLine;
  afterLine?: PickerSourceSnippetLine;
  highlightStartCol?: number;
  highlightEndCol?: number;
  colorKind?: 'style' | 'sprite';
}

export type HostToWorkbenchMessage =
  | {
      type: 'doc/sync';
      source: string;
      format: BlueprintFormat;
      uri?: string;
      label?: string;
      cursorOffset?: number;
      selection?: SelectedElement | null;
    }
  | {
      type: 'kit/loaded';
      baseUri: string | null;
      label: string;
      wasmUri?: string;
      inlineCss?: string;
      inlineManifest?: PackCatalog;
    }
  | {
      type: 'checkpoint/sync';
      source: string | null;
      format: BlueprintFormat;
      savedAt?: number;
      baselineMode?: 'checkpoint' | 'git';
      baselineLabel?: string;
      emptyMessage?: string;
    }
  | {
      type: 'config/sync';
      luaEmitFormat?: 'vanilla' | 'flib';
    }
  | {
      type: 'picker/open';
      request: PickerOpenRequest;
      snippet?: PickerSourceSnippet;
    }
  | {
      type: 'picker/close';
    }
  | {
      type: 'preview/transientPatch';
      selection: SelectedElement | null;
      patch: { style?: string; sprite?: string } | null;
    }
  | {
      type: 'test-lua/sync';
      code: string;
    }
  | {
      type: 'docs/open';
      topicId?: string;
    };

export type WorkbenchToHostMessage =
  | { type: 'workbench/ready' }
  | { type: 'editor/applyEdit'; edit: TextEditSpan }
  | { type: 'editor/revealLine'; line: number }
  | { type: 'kit/requestExtract' }
  | { type: 'kit/requestSelectFolder' }
  | { type: 'checkpoint/requestSave' }
  | { type: 'checkpoint/requestRestore' }
  | { type: 'picker/visibilityChanged'; kind: 'style' | 'sprite' | 'font' | 'color' | null }
  | { type: 'picker/closed' }
  | {
      type: 'preview/transientPatch';
      selection: SelectedElement | null;
      patch: { style?: string; sprite?: string } | null;
    }
  | { type: 'test-lua/requestOpen' }
  | { type: 'lua/requestDiffInEditor'; kind: 'control' | 'data'; fnName: string; emitFormat: 'vanilla' | 'flib' }
  | { type: 'clipboard/copy'; text: string; label: string }
  | { type: 'notify/toast'; message: string };

export interface WorkbenchHostBridge {
  applyEdit(edit: TextEditSpan): void;
  revealLine(line: number): void;
  copyText(text: string, label: string): Promise<void> | void;
  showToast(message: string): void;
}

const HOST_MESSAGE_TYPES = new Set<HostToWorkbenchMessage['type']>([
  'doc/sync',
  'kit/loaded',
  'checkpoint/sync',
  'config/sync',
  'picker/open',
  'picker/close',
  'preview/transientPatch',
  'test-lua/sync',
  'docs/open',
]);

const WORKBENCH_MESSAGE_TYPES = new Set<WorkbenchToHostMessage['type']>([
  'workbench/ready',
  'editor/applyEdit',
  'editor/revealLine',
  'kit/requestExtract',
  'kit/requestSelectFolder',
  'checkpoint/requestSave',
  'checkpoint/requestRestore',
  'picker/visibilityChanged',
  'picker/closed',
  'preview/transientPatch',
  'test-lua/requestOpen',
  'lua/requestDiffInEditor',
  'clipboard/copy',
  'notify/toast',
]);

export function isHostToWorkbenchMessage(val: unknown): val is HostToWorkbenchMessage {
  if (!val || typeof val !== 'object') return false;
  const msg = val as { type?: unknown };
  return typeof msg.type === 'string' && HOST_MESSAGE_TYPES.has(msg.type as HostToWorkbenchMessage['type']);
}

export function isWorkbenchToHostMessage(val: unknown): val is WorkbenchToHostMessage {
  if (!val || typeof val !== 'object') return false;
  const msg = val as { type?: unknown };
  return typeof msg.type === 'string' && WORKBENCH_MESSAGE_TYPES.has(msg.type as WorkbenchToHostMessage['type']);
}
