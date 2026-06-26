import { complete, parseClaudioOutput, validatePlayIds, type ChatMessage } from '@claudio/llm-adapter';
import type Database from 'better-sqlite3';
import type { AppConfig } from '../config.js';

export interface RunLlmResult {
  say: string;
  reason: string;
  play: { id: string; reason?: string }[];
  promptTokens: number;
  completionTokens: number;
}

/**
 * 调用 LLM + Zod 解析 + id 白名单；失败重试 1 次。
 */
export async function runLlm(
  config: AppConfig,
  db: Database.Database,
  messages: ChatMessage[],
  candidateIds: ReadonlySet<string>,
  scene: string,
): Promise<RunLlmResult | null> {
  if (!config.llm.apiKey) {
    return null;
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await complete(
        {
          provider: config.llm.provider,
          model: config.llm.model,
          apiKey: config.llm.apiKey,
          baseUrl: config.llm.baseUrl,
        },
        messages,
      );

      const parsed = parseClaudioOutput(result.raw);
      const validated = validatePlayIds(parsed, candidateIds);

      db.prepare(
        `INSERT INTO usage_log (provider, scene, prompt_tokens, completion_tokens, cost_est, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        config.llm.provider,
        scene,
        result.promptTokens,
        result.completionTokens,
        estimateCost(result.promptTokens, result.completionTokens),
        new Date().toISOString(),
      );

      db.prepare(`INSERT INTO messages (role, content, created_at) VALUES (?, ?, ?)`).run(
        'assistant',
        result.raw,
        new Date().toISOString(),
      );

      return {
        say: validated.say,
        reason: validated.reason,
        play: validated.play,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
      };
    } catch (e) {
      lastError = e;
    }
  }

  console.error('[llm] failed after retry', lastError);
  return null;
}

function estimateCost(prompt: number, completion: number): number {
  // DeepSeek 粗略单价（元/百万 token），仅估算
  return (prompt * 1 + completion * 2) / 1_000_000;
}
