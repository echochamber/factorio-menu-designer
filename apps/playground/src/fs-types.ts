// Narrow TypeScript declarations for Chromium File System Access API and FileSystemObserver.

export interface PermissionDescriptorLike {
  mode?: 'read' | 'readwrite';
}

export interface FileWritableLike {
  write(data: string | Blob | Uint8Array): Promise<void>;
  close(): Promise<void>;
}

export interface FileHandleLike {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable?(): Promise<FileWritableLike>;
}

export interface DirectoryHandleLike {
  kind: 'directory';
  name: string;
  getDirectoryHandle(name: string): Promise<DirectoryHandleLike>;
  getFileHandle(name: string): Promise<FileHandleLike>;
  entries(): AsyncIterableIterator<[string, FileHandleLike | DirectoryHandleLike]>;
  queryPermission?(desc?: PermissionDescriptorLike): Promise<PermissionState>;
  requestPermission?(desc?: PermissionDescriptorLike): Promise<PermissionState>;
}

export interface FileSystemObserverLike {
  observe(handle: DirectoryHandleLike, options?: { recursive?: boolean }): Promise<void>;
  disconnect(): void;
}

export interface FileSystemObserverConstructorLike {
  new (callback: (records: unknown[]) => void): FileSystemObserverLike;
}

export type ShowDirectoryPickerFn = (options?: {
  id?: string;
  mode?: 'read' | 'readwrite';
}) => Promise<DirectoryHandleLike>;

export function getShowDirectoryPicker(): ShowDirectoryPickerFn | undefined {
  return (globalThis as unknown as { showDirectoryPicker?: ShowDirectoryPickerFn }).showDirectoryPicker;
}

export function getFileSystemObserver(): FileSystemObserverConstructorLike | undefined {
  return (globalThis as unknown as { FileSystemObserver?: FileSystemObserverConstructorLike }).FileSystemObserver;
}
