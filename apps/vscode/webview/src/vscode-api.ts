// Portable VS Code acquireVsCodeApi and parent-iframe postMessage wrapper (zero vscode module import).
import type { WorkbenchStorageAdapter } from '@factorio-menu-designer/editor-core';

export interface VsCodeWebviewApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(newState: unknown): void;
}

interface ParentPostMessageTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

interface HostGlobalScope {
  acquireVsCodeApi?: () => VsCodeWebviewApi;
  parent?: ParentPostMessageTarget | null;
  location?: { origin?: string };
}

export function createMemoryVsCodeApi(): VsCodeWebviewApi {
  let state: unknown = undefined;
  return {
    postMessage() {},
    getState() {
      return state;
    },
    setState(next: unknown) {
      state = next;
    },
  };
}

export function createParentWindowHostApi(
  parentTarget: ParentPostMessageTarget,
  targetOrigin = '*',
): VsCodeWebviewApi {
  let state: unknown = undefined;
  const resolvedOrigin = targetOrigin && targetOrigin !== 'null' ? targetOrigin : '*';
  return {
    postMessage(message: unknown) {
      parentTarget.postMessage(message, resolvedOrigin);
    },
    getState() {
      return state;
    },
    setState(next: unknown) {
      state = next;
    },
  };
}

let cachedApi: VsCodeWebviewApi | null = null;

export function getVsCodeApi(): VsCodeWebviewApi {
  if (!cachedApi) {
    const scope = globalThis as unknown as HostGlobalScope;
    if (typeof scope.acquireVsCodeApi === 'function') {
      cachedApi = scope.acquireVsCodeApi();
    } else if (scope.parent && scope.parent !== (scope as unknown) && typeof scope.parent.postMessage === 'function') {
      cachedApi = createParentWindowHostApi(scope.parent, scope.location?.origin ?? '*');
    } else {
      cachedApi = createMemoryVsCodeApi();
    }
  }
  return cachedApi;
}

export function createVsCodeStorageAdapter(api: VsCodeWebviewApi): WorkbenchStorageAdapter {
  const readMap = (): Record<string, string> => {
    const raw = api.getState();
    if (!raw || typeof raw !== 'object') return {};
    const store = (raw as { fuiStorage?: unknown }).fuiStorage;
    if (!store || typeof store !== 'object') return {};
    return { ...(store as Record<string, string>) };
  };

  const writeMap = (next: Record<string, string>) => {
    const raw = api.getState();
    const base = raw && typeof raw === 'object' ? { ...(raw as Record<string, unknown>) } : {};
    base.fuiStorage = next;
    api.setState(base);
  };

  return {
    getItem(key) {
      const map = readMap();
      return Object.prototype.hasOwnProperty.call(map, key) ? (map[key] ?? null) : null;
    },
    setItem(key, value) {
      const map = readMap();
      map[key] = value;
      writeMap(map);
    },
    removeItem(key) {
      const map = readMap();
      if (!Object.prototype.hasOwnProperty.call(map, key)) return;
      delete map[key];
      writeMap(map);
    },
  };
}
