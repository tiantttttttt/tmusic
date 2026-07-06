import {
  complete,
  parseClaudioOutput,
  toChatConfig,
  validatePlayIds,
  type ChatMessage,
  type UnifiedLLMConfig,
} from '@claudio/llm-adapter';
import type Database from 'better-sqlite3';
import type { AppConfig } from '../config.js';
import { createCursorSessionStore } from './cursor-session-store.js';

export interface RunLlmResult {
  say: string;
  reason: string;
  play: { id: string; reason?: string }[];
  promptTokens: number;
  completionTokens: number;
}

function buildUnifiedConfig(config: AppConfig): UnifiedLLMConfig {
  return {
    backend: config.llm.backend,
    provider: config.llm.provider,
    model: config.llm.model,
    apiKey: config.llm.apiKey,
    baseUrl: config.llm.baseUrl,
    cursorApiKey: config.llm.cursor.apiKey,
    cursorModel: config.llm.cursor.model,
    cursorTimeoutMs: config.llm.cursor.timeoutMs,
  };
}

function hasApiKey(config: AppConfig): boolean {
  if (config.llm.backend === 'cursor') {
    return Boolean(config.llm.cursor.apiKey);
  }
  return Boolean(config.llm.apiKey);
}

async function invokeComplete(
  db: Database.Database,
  unified: UnifiedLLMConfig,
  messages: ChatMessage[],
) {
  const sessionStore =
    unified.backend === 'cursor' ? createCursorSessionStore(db) : undefined;
  return complete(unified, messages, sessionStore);
}

/**
 * 调用 LLM + Zod 解析 + id 白名单；失败重试 1 次。
 * cursor backend 失败时可降级到 chat（CURSOR_FALLBACK_CHAT）。
 */
export async function runLlm(
  config: AppConfig,
  db: Database.Database,
  messages: ChatMessage[],
  candidateIds: ReadonlySet<string>,
  scene: string,
): Promise<RunLlmResult | null> {
  if (!hasApiKey(config)) {
    return null;
  }

  const unified = buildUnifiedConfig(config);
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let result;
      try {
        result = await invokeComplete(db, unified, messages);
      } catch (cursorErr) {
        if (
          unified.backend === 'cursor' &&
          config.llm.cursor.fallbackToChat &&
          config.llm.apiKey
        ) {
          result = await invokeComplete(db, toChatConfig(unified), messages);
        } else {
          throw cursorErr;
        }
      }

      const parsed = parseClaudioOutput(result.raw);
      const validated = validatePlayIds(parsed, candidateIds);

      db.prepare(
        `INSERT INTO usage_log (provider, scene, prompt_tokens, completion_tokens, cost_est, created_at, backend, agent_id, run_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        result.backend === 'cursor' ? 'cursor' : config.llm.provider,
        scene,
        result.promptTokens,
        result.completionTokens,
        estimateCost(result.promptTokens, result.completionTokens, result.backend),
        new Date().toISOString(),
        result.backend,
        result.agentId ?? null,
        result.runId ?? null,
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

function estimateCost(prompt: number, completion: number, backend: string): number {
  if (backend === 'cursor') {
    return 0;
  }
  return (prompt * 1 + completion * 2) / 1_000_000;
}
