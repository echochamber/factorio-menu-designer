import { describe, expect, it } from 'vitest';
import { parseBlueprintAuto, validateBlueprint } from '@echochamber/factorio-menu-designer';
import { SAMPLES } from '@factorio-menu-designer/editor-core';
import { WireframeFallbackProvider } from '@factorio-menu-designer/workbench-ui';
import type { DirectoryHandleLike, FileHandleLike } from './fs-types.js';
import { LocalFolderAssetProvider } from './local-folder-assets.js';
import { listPrototypeFiles, snapshotDirectory } from './watcher.js';

function fakeDir(files: Record<string, string | Uint8Array>, mtime = 100): DirectoryHandleLike {
  return {
    kind: 'directory',
    name: 'mock-dir',
    async getDirectoryHandle(name) {
      const prefix = `${name}/`;
      const nested: Record<string, string | Uint8Array> = {};
      for (const [k, v] of Object.entries(files)) {
        if (k.startsWith(prefix)) nested[k.slice(prefix.length)] = v;
      }
      if (!Object.keys(nested).length) throw new Error(`Missing dir ${name}`);
      return fakeDir(nested, mtime);
    },
    async getFileHandle(name): Promise<FileHandleLike> {
      const body = files[name];
      if (body === undefined) throw new Error(`Missing file ${name}`);
      const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body;
      return {
        kind: 'file',
        name,
        async getFile() {
          return {
            name,
            size: bytes.byteLength,
            lastModified: mtime,
            async text() {
              return new TextDecoder().decode(bytes);
            },
            slice: () => new Blob([new Uint8Array(bytes)]),
          } as unknown as File;
        },
      };
    },
    async *entries() {
      for (const name of Object.keys(files).sort()) {
        if (name.includes('/')) continue;
        yield [name, await this.getFileHandle(name)];
      }
    },
  };
}

describe('playground browser host: examples, LocalFolderAssetProvider, and folder watcher', () => {
  it('validates built-in starter samples cleanly against WireframeFallbackProvider', async () => {
    const provider = new WireframeFallbackProvider();
    const manifest = await provider.loadManifest();
    const css = await provider.loadKitCss();
    expect(css).toContain('.frame');

    for (const sample of SAMPLES) {
      const doc = parseBlueprintAuto(sample.source);
      expect(doc.diagnostics).toEqual([]);
      expect(validateBlueprint(doc, manifest)).toEqual([]);
    }
  });

  it('loads pack.json, kit.css, lazy icon blobs, and rejects traversal from a DirectoryHandleLike', async () => {
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    let revoked = 0;
    URL.createObjectURL = () => 'blob:mock-icon-1';
    URL.revokeObjectURL = () => {
      revoked++;
    };

    try {
      const dir = fakeDir({
        'kit.css': '.frame{color:#fff}',
        'pack.json': JSON.stringify({
          icons: {
            'item/iron-plate': { class: 'fui-icon-item-iron-plate', file: 'icons/item/iron-plate.png', w: 64, h: 64 },
            'item/bad': { class: 'fui-icon-bad', file: '../secret.png', w: 64, h: 64 },
          },
          styles: { frame: { type: 'frame_style', status: 'full' } },
          made_from: { game_version: '2.1.25', mods: ['base'] },
        }),
        'icons/item/iron-plate.png': new Uint8Array([137, 80, 78, 71]),
      });

      const provider = new LocalFolderAssetProvider(dir, 'extracted');
      expect(await provider.loadKitCss()).toBe('.frame{color:#fff}');
      const m = await provider.loadManifest();
      expect(m.made_from?.game_version).toBe('2.1.25');
      expect(await provider.getIconUrl('item/iron-plate')).toBe('blob:mock-icon-1');
      expect(await provider.getIconUrl('item/bad')).toBeNull();
      expect(await provider.getIconUrl('item/missing')).toBeNull();
      provider.dispose();
      expect(revoked).toBe(1);
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });

  it('lists and snapshots .fui.{html,yaml,yml,lua} files in a watched directory', async () => {
    const dir = fakeDir(
      {
        'a.fui.html': '<fui-frame />',
        'notes.md': 'ignore',
        'b.fui.yaml': 'type: label\ncaption: Hi',
        'c.fui.lua': 'return { type = "frame" }',
      },
      42,
    );
    expect(await listPrototypeFiles(dir)).toEqual(['a.fui.html', 'b.fui.yaml', 'c.fui.lua']);
    expect(await snapshotDirectory(dir)).toBe('a.fui.html:42:13|b.fui.yaml:42:23|c.fui.lua:42:25');
  });
});
