import type { NeteaseClient } from './client.js';

interface LoginStatusData {
  code?: number;
  account?: { id?: number } | null;
  profile?: { userId?: number } | null;
}

/** POST /login/status — 需有效 cookie 且 account 存在才算已登录 */
export async function getLoginStatus(client: NeteaseClient): Promise<'ok' | 'expired' | 'unknown'> {
  try {
    const res = await client.post<LoginStatusData>('/login/status', {});
    const data = res.data ?? (res as unknown as LoginStatusData);
    const account = data?.account ?? data?.profile;
    if (account && ('id' in account ? account.id : account.userId)) {
      return 'ok';
    }
    if (data?.code === 301 || res.code === 301) {
      return 'expired';
    }
    return client.cookie() ? 'expired' : 'unknown';
  } catch {
    return 'unknown';
  }
}
