import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { complete } from '../complete.js';
import type { CursorSessionStore, UnifiedLLMConfig } from '../types.js';

describe('complete router', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('routes chat backend to openai-compatible endpoint', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"say":"","play":[],"reason":""}' } }],
          usage: { prompt_tokens: 10, completion_tokens: 5 },
        }),
        { status: 200 },
      ),
    );

    const config: UnifiedLLMConfig = {
      backend: 'chat',
      provider: 'deepseek',
      model: 'deepseek-chat',
      apiKey: 'sk-test',
      baseUrl: 'https://api.deepseek.com/v1',
    };

    const result = await complete(config, [{ role: 'user', content: 'hi' }]);
    expect(result.backend).toBe('chat');
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/chat/completions');
  });

  it('requires session store for cursor backend', async () => {
    const config: UnifiedLLMConfig = {
      backend: 'cursor',
      provider: 'cursor',
      model: 'composer-2.5',
      apiKey: 'key',
      cursorApiKey: 'key',
    };

    await expect(complete(config, [{ role: 'user', content: 'hi' }])).rejects.toThrow(
      'CursorSessionStore',
    );
  });

  it('routes cursor backend when session store provided', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            agent: { id: 'bc-a' },
            run: { id: 'run-a', status: 'CREATING' },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'run-a',
            status: 'FINISHED',
            result: '{"say":"","play":[],"reason":""}',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ runs: [] }), { status: 200 }));

    const store: CursorSessionStore = {
      getAgentId: () => null,
      setAgentId: () => {},
      clearAgentId: () => {},
    };

    const result = await complete(
      {
        backend: 'cursor',
        provider: 'cursor',
        model: 'composer-2.5',
        apiKey: 'key',
        cursorApiKey: 'key',
        cursorTimeoutMs: 5000,
      },
      [{ role: 'user', content: 'hi' }],
      store,
    );

    expect(result.backend).toBe('cursor');
    expect(String(fetchMock.mock.calls[0][0])).toContain('/v1/agents');
  });
});
