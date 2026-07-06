import { Buffer } from 'node:buffer';

const CURSOR_API_BASE = 'https://api.cursor.com';

export class CursorApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'CursorApiError';
    this.status = status;
    this.code = code;
  }
}

export function isAgentBusyError(err: unknown): boolean {
  return err instanceof CursorApiError && err.status === 409;
}

interface CreateAgentResponse {
  agent: { id: string };
  run: { id: string; status: string };
}

interface CreateRunResponse {
  run: { id: string; status: string };
}

interface RunResponse {
  id: string;
  status: string;
  result?: string;
}

interface UsageRunEntry {
  id: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

interface UsageResponse {
  runs?: UsageRunEntry[];
}

function authHeader(apiKey: string): string {
  return `Basic ${Buffer.from(`${apiKey}:`).toString('base64')}`;
}

async function cursorFetch<T>(
  apiKey: string,
  path: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(`${CURSOR_API_BASE}${path}`, {
    ...init,
    signal,
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader(apiKey),
      ...(init.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    const text = await res.text();
    try {
      const body = JSON.parse(text) as { error?: string; message?: string; code?: string };
      const code = body.code ?? body.error;
      throw new CursorApiError(
        body.message ?? body.error ?? `Cursor API ${res.status}`,
        res.status,
        code,
      );
    } catch (e) {
      if (e instanceof CursorApiError) throw e;
      throw new CursorApiError(text || `Cursor API ${res.status}`, res.status);
    }
  }

  return (await res.json()) as T;
}

export async function createAgent(
  apiKey: string,
  promptText: string,
  modelId: string,
  signal?: AbortSignal,
): Promise<{ agentId: string; runId: string }> {
  const data = await cursorFetch<CreateAgentResponse>(
    apiKey,
    '/v1/agents',
    {
      method: 'POST',
      body: JSON.stringify({
        prompt: { text: promptText },
        model: { id: modelId },
      }),
    },
    signal,
  );
  return { agentId: data.agent.id, runId: data.run.id };
}

export async function createRun(
  apiKey: string,
  agentId: string,
  promptText: string,
  signal?: AbortSignal,
): Promise<string> {
  const data = await cursorFetch<CreateRunResponse>(
    apiKey,
    `/v1/agents/${agentId}/runs`,
    {
      method: 'POST',
      body: JSON.stringify({
        prompt: { text: promptText },
      }),
    },
    signal,
  );
  return data.run.id;
}

const TERMINAL_STATUSES = new Set(['FINISHED', 'ERROR', 'CANCELLED', 'EXPIRED']);

export async function pollRunUntilDone(
  apiKey: string,
  agentId: string,
  runId: string,
  timeoutMs: number,
): Promise<RunResponse> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const controller = new AbortController();
    const remaining = deadline - Date.now();
    const timer = setTimeout(() => controller.abort(), Math.min(remaining, 15_000));

    try {
      const run = await cursorFetch<RunResponse>(
        apiKey,
        `/v1/agents/${agentId}/runs/${runId}`,
        { method: 'GET' },
        controller.signal,
      );

      if (TERMINAL_STATUSES.has(run.status)) {
        return run;
      }
    } finally {
      clearTimeout(timer);
    }

    await sleep(Math.min(1000, deadline - Date.now()));
  }

  throw new CursorApiError(`Cursor run poll timeout after ${timeoutMs}ms`, 408, 'timeout');
}

export async function fetchRunUsage(
  apiKey: string,
  agentId: string,
  runId: string,
): Promise<{ promptTokens: number; completionTokens: number }> {
  try {
    const data = await cursorFetch<UsageResponse>(
      apiKey,
      `/v1/agents/${agentId}/usage?runId=${encodeURIComponent(runId)}`,
      { method: 'GET' },
    );
    const entry = data.runs?.find((r) => r.id === runId) ?? data.runs?.[0];
    return {
      promptTokens: entry?.usage?.inputTokens ?? 0,
      completionTokens: entry?.usage?.outputTokens ?? 0,
    };
  } catch {
    return { promptTokens: 0, completionTokens: 0 };
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}
