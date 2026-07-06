/** Hub 客户端配置 — PWA 与桌宠共用同一份请求逻辑，仅 baseUrl / clientId 不同 */
export interface HubClientConfig {
  /** PWA: '' （同源，走 vite proxy）；桌宠：'http://127.0.0.1:3000' */
  baseUrl: string;
  /** 注入 X-Client-Id，避免多端共用 LOCAL_TOKEN 时限流桶互相冲突 */
  clientId: 'pwa' | 'pet';
  getToken: () => string;
  onUnauthorized?: () => void;
}

/** Hub 返回非 2xx 时抛出，携带 HTTP 状态码方便调用方区分处理 */
export class HubApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'HubApiError';
    this.status = status;
  }
}

export interface HubClient {
  api<T>(path: string, options?: RequestInit): Promise<T>;
  resolveAudioStreamUrl(trackId: string): Promise<string>;
}

interface StreamTicketResponse {
  ticket: string;
  expiresInSec: number;
  id: string;
}

/** 创建 Hub API 客户端 — 自动附带 X-Local-Token / X-Client-Id */
export function createHubClient(config: HubClientConfig): HubClient {
  async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
    const headers = new Headers(options.headers);
    const token = config.getToken();
    if (token) headers.set('X-Local-Token', token);
    headers.set('X-Client-Id', config.clientId);
    headers.set('Content-Type', 'application/json');

    const res = await fetch(`${config.baseUrl}${path}`, { ...options, headers });

    if (res.status === 401) {
      config.onUnauthorized?.();
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      throw new HubApiError(body.message ?? body.error ?? `HTTP ${res.status}`, res.status);
    }
    return res.json() as Promise<T>;
  }

  async function resolveAudioStreamUrl(trackId: string): Promise<string> {
    const { ticket } = await api<StreamTicketResponse>(
      `/api/stream-ticket?id=${encodeURIComponent(trackId)}`,
    );
    return `${config.baseUrl}/api/stream?id=${encodeURIComponent(trackId)}&ticket=${encodeURIComponent(ticket)}`;
  }

  return { api, resolveAudioStreamUrl };
}
