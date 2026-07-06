import type { AssembledContext } from './assemble-raw.js';

/**
 * Token 预算压缩 — Step 10 完善；Phase 1 先截断语料长度。
 * 候选池 id 行永不删除。
 */
export function compressForLLM(ctx: AssembledContext, _budgetTokens = 6000): AssembledContext {
  const system = ctx.messages.find((m) => m.role === 'system');
  if (!system) return ctx;

  const maxLen = 12000;
  if (system.content.length <= maxLen) return ctx;

  const marker = '【候选曲库';
  const idx = system.content.indexOf(marker);
  if (idx < 0) return ctx;

  const head = system.content.slice(0, idx);
  const pool = system.content.slice(idx);
  const trimmedHead = head.slice(0, maxLen - pool.length - 100) + '\n...(语料已截断)\n\n';
  system.content = trimmedHead + pool;

  return ctx;
}
