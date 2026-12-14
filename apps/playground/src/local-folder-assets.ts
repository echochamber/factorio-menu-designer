// Chromium File System Access API asset provider (reads kit.css, pack.json, and PNG Blob URLs from a local folder).
import {
  MAX_PACK_FILE_BYTES,
  isSafeRelativeAssetPath,
  type AssetProvider,
  type PackManifestLite,
} from '@factorio-menu-designer/workbench-ui';
import type { DirectoryHandleLike } from './fs-types.js';

const MAX_CACHED_BLOB_URLS = 600;

export class LocalFolderAssetProvider implements AssetProvider {
  readonly mode = 'local' as const;
  private manifest: PackManifestLite | null = null;
  private readonly dirCache = new Map<string, Promise<DirectoryHandleLike>>();
  private readonly urlCache = new Map<string, Promise<string | null>>();
  private readonly liveUrls = new Map<string, string>();
  private disposed = false;

  constructor(private readonly dir: DirectoryHandleLike, readonly label: string) {}

  private resolveDirectory(segments: readonly string[]): Promise<DirectoryHandleLike> {
    if (!segments.length) return Promise.resolve(this.dir);
    const key = segments.join('/');
    const cached = this.dirCache.get(key);
    if (cached) return cached;

    const pending = (async () => {
      const parent = await this.resolveDirectory(segments.slice(0, -1));
      return parent.getDirectoryHandle(segments.at(-1)!);
    })().catch((err) => {
      this.dirCache.delete(key);
      throw err;
    });

    this.dirCache.set(key, pending);
    return pending;
  }

  private async resolveRelativeFile(relPath: string): Promise<File> {
    if (!isSafeRelativeAssetPath(relPath)) {
      throw new Error(`Unsafe asset path: ${relPath}`);
    }
    const parts = relPath.split('/');
    const parent = await this.resolveDirectory(parts.slice(0, -1));
    const fh = await parent.getFileHandle(parts.at(-1)!);
    return fh.getFile();
  }

  private touchLiveUrl(spritePath: string, url: string): void {
    this.liveUrls.delete(spritePath);
    this.liveUrls.set(spritePath, url);
    while (this.liveUrls.size > MAX_CACHED_BLOB_URLS) {
      const oldest = this.liveUrls.entries().next().value as [string, string] | undefined;
      if (!oldest) break;
      const [oldKey, oldUrl] = oldest;
      this.liveUrls.delete(oldKey);
      this.urlCache.delete(oldKey);
      URL.revokeObjectURL(oldUrl);
    }
  }

  async loadManifest(): Promise<PackManifestLite> {
    if (this.manifest) return this.manifest;
    const fh = await this.dir.getFileHandle('pack.json');
    const file = await fh.getFile();
    if (file.size > MAX_PACK_FILE_BYTES) {
      throw new Error('pack.json exceeds maximum allowed size');
    }
    const parsed = JSON.parse(await file.text()) as PackManifestLite;
    if (!parsed || typeof parsed !== 'object' || !parsed.icons) {
      throw new Error('Selected folder does not contain a valid pack.json');
    }
    this.manifest = parsed;
    return parsed;
  }

  async loadKitCss(): Promise<string> {
    const fh = await this.dir.getFileHandle('kit.css');
    const file = await fh.getFile();
    if (file.size > MAX_PACK_FILE_BYTES) {
      throw new Error('kit.css exceeds maximum allowed size');
    }
    return file.text();
  }

  getIconUrl(spritePath: string): Promise<string | null> {
    const existing = this.urlCache.get(spritePath);
    if (existing) {
      const liveUrl = this.liveUrls.get(spritePath);
      if (liveUrl) this.touchLiveUrl(spritePath, liveUrl);
      return existing;
    }

    const pending = (async (): Promise<string | null> => {
      const manifest = await this.loadManifest();
      const info = manifest.icons[spritePath];
      if (!info?.file) return null;
      try {
        const file = await this.resolveRelativeFile(info.file);
        if (this.disposed) return null;
        const url = URL.createObjectURL(file);
        this.touchLiveUrl(spritePath, url);
        return url;
      } catch {
        return null;
      }
    })();

    this.urlCache.set(spritePath, pending);
    return pending;
  }

  dispose(): void {
    this.disposed = true;
    for (const url of this.liveUrls.values()) URL.revokeObjectURL(url);
    this.liveUrls.clear();
    this.urlCache.clear();
    this.dirCache.clear();
  }
}
