import type { NeteaseApiResponse } from '../types.js';

/** 网易云 API HTTP 客户端 — 所有请求走 Hub 内网 baseUrl，可附带登录 cookie */
export class NeteaseClient {
  constructor(
    private readonly baseUrl: string,
    private readonly getCookie?: () => string | undefined,
  ) {}

  cookie(): string | undefined {
    return this.getCookie?.()?.trim() || undefined;
  }

  private withCookie(params?: Record<string, string | number>): Record<string, string | number> {
    const next = { ...(params ?? {}) };
    const cookie = this.cookie();
    if (cookie && !next.cookie) {
      next.cookie = cookie;
    }
    return next;
  }

  async get<T>(
    path: string,
    params?: Record<string, string | number>,
  ): Promise<NeteaseApiResponse<T>> {
    const url = new URL(path, this.baseUrl.endsWith('/') ? this.baseUrl : `${this.baseUrl}/`);
    for (const [k, v] of Object.entries(this.withCookie(params))) {
      url.searchParams.set(k, String(v));
    }
    url.searchParams.set('timestamp', String(Date.now()));
    const res = await fetch(url.toString());
    if (!res.ok) {
      throw new Error(`Netease API ${path} failed: ${res.status}`);
    }
    return (await res.json()) as NeteaseApiResponse<T>;
  }

  async post<T>(path: string, body?: Record<string, unknown>): Promise<NeteaseApiResponse<T>> {
    const url = new URL(path, this.baseUrl.endsWith('/') ? this.baseUrl : `${this.baseUrl}/`);
    url.searchParams.set('timestamp', String(Date.now()));
    const payload = { ...(body ?? {}) };
    const cookie = this.cookie();
    if (cookie && payload.cookie === undefined) {
      payload.cookie = cookie;
    }
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      throw new Error(`Netease API ${path} failed: ${res.status}`);
    }
    return (await res.json()) as NeteaseApiResponse<T>;
  }
}
