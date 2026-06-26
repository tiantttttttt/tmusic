import type { NeteaseClient } from './client.js';

interface LoginStatusData {
  code?: number;
}

/** GET /login/status — Cookie 失效时需 Settings 提示重新扫码 */
export async function getLoginStatus(client: NeteaseClient): Promise<'ok' | 'expired' | 'unknown'> {
  try {
    const res = await client.get<LoginStatusData>('/login/status');
    const data = res.data as LoginStatusData | undefined;
    if (data?.code === 200 || res.code === 200) {
      return 'ok';
    }
    if (data?.code === 301 || res.code === 301) {
      return 'expired';
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}
