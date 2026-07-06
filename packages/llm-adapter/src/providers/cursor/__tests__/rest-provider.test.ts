import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { completeViaCursorRest } from '../rest-provider.js';
import type { CursorSessionStore, UnifiedLLMConfig } from '../../../types.js';

const config: UnifiedLLMConfig = {
  backend: 'cursor',
  provider: 'cursor',
  model: 'composer-2.5',
  apiKey: 'test-key',
  cursorApiKey: 'test-key',
  cursorModel: 'composer-2.5',
  cursorTimeoutMs: 5000,
};

function mockStore(initial: string | null = null): CursorSessionStore {
  let id = initial;
  return {
    getAgentId: () => id,
    setAgentId: (next) => {
      id = next;
    },
    clearAgentId: () => {
      id = null;
    },
  };
}

describe('completeViaCursorRest', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates agent on first call and returns result', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            agent: { id: 'bc-test-agent' },
            run: { id: 'run-1', status: 'CREATING' },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'run-1',
            status: 'FINISHED',
            result: '{"say":"好","play":[{"id":"1"}],"reason":"jazz"}',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            runs: [
              {
                id: 'run-1',
                usage: { inputTokens: 100, outputTokens: 20 },
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const store = mockStore();
    const result = await completeViaCursorRest(
      config,
      [{ role: 'user', content: '来点爵士' }],
      store,
    );

    expect(store.getAgentId()).toBe('bc-test-agent');
    expect(result.backend).toBe('cursor');
    expect(result.agentId).toBe('bc-test-agent');
    expect(result.runId).toBe('run-1');
    expect(result.raw).toContain('"say"');
    expect(result.promptTokens).toBe(100);
    expect(result.completionTokens).toBe(20);
  });

  it('reuses agent id and creates follow-up run', async () => {
    const fetchMock = vi.mocked(fetch);
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ run: { id: 'run-2', status: 'CREATING' } }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'run-2',
            status: 'FINISHED',
            result: '{"say":"","play":[],"reason":"ok"}',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ runs: [] }), { status: 200 }));

    const store = mockStore('bc-existing');
    const result = await completeViaCursorRest(
      config,
      [{ role: 'user', content: '下一首' }],
      store,
    );

    expect(result.runId).toBe('run-2');
    const firstUrl = String(fetchMock.mock.calls[0][0]);
    expect(firstUrl).toContain('/v1/agents/bc-existing/runs');
  });
});
