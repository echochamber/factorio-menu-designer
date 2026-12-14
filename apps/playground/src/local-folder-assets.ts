// Chromium File System Access API asset provider (reads kit.css, pack.json, and PNG Blob URLs from a local folder).
import {
  MAX_PACK_FILE_BYTES,
  isSafeRelativeAssetPath,
  type AssetProvider,
  type PackManifestLite,
} from '@factorio-menu-designer/workbench-ui';
import type { DirectoryHandleLike } from './fs-types.js';

async function resolveRelativeFile(root: DirectoryHandleLike, relPath: string): Promise<File> {
  if (!isSafeRelativeAssetPath(relPath)) {
    throw new Error(`Unsafe asset path: ${relPath}`);
  }
  const parts = relPath.split('/');
  let dir = root;
  for (let i = 0; i < parts.length - 1; i++) {
    dir = await dir.getDirectoryHandle(parts[i]!);
  }
  const fh = await dir.getFileHandle(parts.at(-1)!);
  return fh.getFile();
}

export class LocalFolderAssetProvider implements AssetProvider {
  readonly mode = 'local' as const;
  private manifest: PackManifestLite | null = null;
  private readonly urlCache = new Map<string, Promise<string | null>>();
  private readonly createdUrls: string[] = [];

  constructor(private readonly dir: DirectoryHandleLike, readonly label: string) {}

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
    if (existing) return existing;

    const pending = (async (): Promise<string | null> => {
      const manifest = await this.loadManifest();
      const info = manifest.icons[spritePath];
      if (!info?.file) return null;
      try {
        const file = await resolveRelativeFile(this.dir, info.file);
        const url = URL.createObjectURL(file);
        this.createdUrls.push(url);
        return url;
      } catch {
        return null;
      }
    })();

    this.urlCache.set(spritePath, pending);
    return pending;
  }

  dispose(): void {
    for (const url of this.createdUrls) URL.revokeObjectURL(url);
    this.createdUrls.length = 0;
    this.urlCache.clear();
  }
}
