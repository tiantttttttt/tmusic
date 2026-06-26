const TOKEN_KEY = 'claudio_token';

/** 从 localStorage 读取 Hub 认证 token */
export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? '';
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

/** Hub API 客户端 — 自动附带 X-Local-Token */
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  const token = getToken();
  if (token) headers.set('X-Local-Token', token);
  headers.set('Content-Type', 'application/json');

  const res = await fetch(path, { ...options, headers });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new Error(err.message ?? err.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

interface StreamTicketResponse {
  ticket: string;
  expiresInSec: number;
  id: string;
}

/** 获取短时 stream ticket 并组装 audio src（不含永久 LOCAL_TOKEN） */
export async function resolveAudioStreamUrl(trackId: string): Promise<string> {
  const { ticket } = await api<StreamTicketResponse>(
    `/api/stream-ticket?id=${encodeURIComponent(trackId)}`,
  );
  return `/api/stream?id=${encodeURIComponent(trackId)}&ticket=${encodeURIComponent(ticket)}`;
}
