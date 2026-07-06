import type { ChatMessage } from '../../normalize-messages.js';
import { normalizeMessages } from '../../normalize-messages.js';
import type { LLMCompleteResult, UnifiedLLMConfig } from '../../types.js';

/**
 * OpenAI 兼容 chat/completions — DeepSeek / 豆包 / MiMo 等。
 */
export async function completeChat(
  config: UnifiedLLMConfig,
  messages: ChatMessage[],
): Promise<LLMCompleteResult> {
  const baseUrl = (config.baseUrl ?? 'https://api.deepseek.com/v1').replace(/\/$/, '');
  const normalized = normalizeMessages(messages, config.provider);

  const res = await fetch(`${baseUrl}/chat/completions`, {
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
    backend: 'chat',
  };
}
