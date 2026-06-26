import type { ChatMessage } from '../normalize-messages.js';
import { normalizeMessages } from '../normalize-messages.js';

export interface LLMConfig {
  provider: string;
  model: string;
  apiKey: string;
  baseUrl: string;
}

export interface LLMCompleteResult {
  raw: string;
  promptTokens: number;
  completionTokens: number;
}

/**
 * DeepSeek OpenAI 兼容 API — Phase 1 默认 provider。
 */
export async function complete(
  config: LLMConfig,
  messages: ChatMessage[],
): Promise<LLMCompleteResult> {
  const normalized = normalizeMessages(messages, config.provider);

  const res = await fetch(`${config.baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: normalized,
      response_format: { type: 'json_object' },
      temperature: 0.7,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`LLM API error ${res.status}: ${text}`);
  }

  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const raw = data.choices?.[0]?.message?.content ?? '';
  return {
    raw,
    promptTokens: data.usage?.prompt_tokens ?? 0,
    completionTokens: data.usage?.completion_tokens ?? 0,
  };
}
