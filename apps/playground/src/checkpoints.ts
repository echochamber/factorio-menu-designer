// Persistent per-file/per-sample checkpoint store for the browser playground (preserves fui-playground:checkpoint:v1:* keys).
import type { BlueprintFormat } from '@echochamber/factorio-menu-designer';
import type { WorkbenchStorageAdapter } from '@factorio-menu-designer/editor-core';
import type { SavedCheckpoint } from '@factorio-menu-designer/workbench-ui';

export class CheckpointStore {
  private cachedKey = '';
  private cachedValue: SavedCheckpoint | null = null;

  constructor(
    private readonly storage: WorkbenchStorageAdapter,
    private readonly prefix: string,
  ) {}

  load(ctxKey: string): SavedCheckpoint | null {
    if (ctxKey === this.cachedKey) return this.cachedValue;
    this.cachedKey = ctxKey;
    const raw = this.storage.getItem(this.prefix + ctxKey);
    if (!raw) {
      this.cachedValue = null;
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as Partial<SavedCheckpoint>;
      if (typeof parsed.source !== 'string') {
        this.cachedValue = null;
        return null;
      }
      const format: BlueprintFormat =
        parsed.format === 'html' || parsed.format === 'yaml' ? parsed.format : 'lua';
      this.cachedValue = { source: parsed.source, format, savedAt: Number(parsed.savedAt) || Date.now() };
      return this.cachedValue;
    } catch {
      this.cachedValue = null;
      return null;
    }
  }

  save(ctxKey: string, source: string, format: BlueprintFormat): SavedCheckpoint {
    const cp: SavedCheckpoint = { source, format, savedAt: Date.now() };
    this.cachedKey = ctxKey;
    this.cachedValue = cp;
    this.storage.setItem(this.prefix + ctxKey, JSON.stringify(cp));
    return cp;
  }
}
