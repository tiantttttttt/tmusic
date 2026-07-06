/** Hub 本地 Token 的存取抽象 — PWA 用 localStorage，桌宠可传入 Tauri store 兼容实现 */
export interface TokenStorage {
  get(): string;
  set(token: string): void;
}

/** 兼容 Web Storage（localStorage/sessionStorage）最小接口，避免强依赖 DOM lib 类型 */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const DEFAULT_KEY = 'claudio_token';

/** 基于 Web Storage 接口实现的 TokenStorage；桌宠若无 localStorage 可自行适配 StorageLike */
export function createWebTokenStorage(storage: StorageLike, key = DEFAULT_KEY): TokenStorage {
  return {
    get: () => storage.getItem(key) ?? '',
    set: (token: string) => storage.setItem(key, token),
  };
}

/** 纯内存实现 — 测试或桌宠开发态临时使用 */
export function createMemoryTokenStorage(initial = ''): TokenStorage {
  let token = initial;
  return {
    get: () => token,
    set: (next: string) => {
      token = next;
    },
  };
}
