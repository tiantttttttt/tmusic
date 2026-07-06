import { createHubClient, createWebTokenStorage } from '@claudio/client-core';

/** PWA 走 vite proxy 同源，baseUrl 留空；X-Client-Id 固定 'pwa' 避免与桌宠共享限流桶 */
const tokenStorage = createWebTokenStorage(localStorage);

export const hub = createHubClient({
  baseUrl: '',
  clientId: 'pwa',
  getToken: () => tokenStorage.get(),
});

export function getToken(): string {
  return tokenStorage.get();
}

export function setToken(token: string): void {
  tokenStorage.set(token);
}
