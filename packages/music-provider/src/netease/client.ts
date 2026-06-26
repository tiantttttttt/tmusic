import type { NeteaseApiResponse } from '../types.js';

/** 网易云 API HTTP 客户端 — 所有请求走 Hub 内网 baseUrl，不暴露公网 */
export class NeteaseClient {
  constructor(private readonly baseUrl: string) {}

  async get<T>(path: string, params?: Record<string, string | number>): Promise<NeteaseApiResponse<T>> {
    const url = new URL(path, this.baseUrl.endsWith('/') ? this.baseUrl : `${this.baseUrl}/`);
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        url.searchParams.set(k, String(v));
      }
    }
    const res = await fetch(url.toString());
    if (!res.ok) {
      throw new Error(`Netease API ${path} failed: ${res.status}`);
    }
    return (await res.json()) as NeteaseApiResponse<T>;
  }
}
