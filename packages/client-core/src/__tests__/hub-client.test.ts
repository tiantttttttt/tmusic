import { describe, expect, it, vi, afterEach } from 'vitest';
import { createHubClient } from '../hub-client.js';

describe('createHubClient', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('attaches X-Local-Token and X-Client-Id headers', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    global.fetch = fetchMock as unknown as typeof fetch;

    const hub = createHubClient({
      baseUrl: 'http://127.0.0.1:3000',
      clientId: 'pet',
      getToken: () => 'secret-token',
    });

    await hub.api('/api/now');

    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const [url, init] = call;
    expect(url).toBe('http://127.0.0.1:3000/api/now');
    const headers = init.headers as Headers;
    expect(headers.get('X-Local-Token')).toBe('secret-token');
    expect(headers.get('X-Client-Id')).toBe('pet');
  });

  it('throws HubApiError with status on non-2xx response', async () => {
    global.fetch = vi.fn(
      async () => new Response(JSON.stringify({ error: 'nope' }), { status: 401 }),
    ) as unknown as typeof fetch;

    const hub = createHubClient({
      baseUrl: '',
      clientId: 'pwa',
      getToken: () => '',
    });

    await expect(hub.api('/api/now')).rejects.toMatchObject({
      name: 'HubApiError',
      message: 'nope',
      status: 401,
    });
  });

  it('calls onUnauthorized when Hub returns 401', async () => {
    const onUnauthorized = vi.fn();
    global.fetch = vi.fn(
      async () => new Response(JSON.stringify({}), { status: 401 }),
    ) as unknown as typeof fetch;

    const hub = createHubClient({
      baseUrl: '',
      clientId: 'pwa',
      getToken: () => '',
      onUnauthorized,
    });

    await hub.api('/api/now').catch(() => undefined);
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('resolveAudioStreamUrl builds absolute URL with baseUrl prefix', async () => {
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain('/api/stream-ticket?id=song1');
      return new Response(
        JSON.stringify({ ticket: 'tkt123', expiresInSec: 300, id: 'song1' }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const hub = createHubClient({
      baseUrl: 'http://127.0.0.1:3000',
      clientId: 'pet',
      getToken: () => '',
    });

    const streamUrl = await hub.resolveAudioStreamUrl('song1');
    expect(streamUrl).toBe(
      'http://127.0.0.1:3000/api/stream?id=song1&ticket=tkt123',
    );
  });
});
