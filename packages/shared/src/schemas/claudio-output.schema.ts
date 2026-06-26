/**
 * LLM 输出 Zod 校验 — 解析失败或 id 越界时走 4.5 降级链。
 * say 限 120 字控制 TTS 成本（Phase 2）。
 */
import { z } from 'zod';

export const PlayItemSchema = z.object({
  id: z.string().min(1),
  reason: z.string().optional(),
});

export const ClaudioOutputSchema = z.object({
  say: z.string().max(120).default(''),
  play: z.array(PlayItemSchema).default([]),
  reason: z.string().default(''),
  segue: z.string().optional(),
  search: z.string().max(200).optional(),
});

/** POST /api/chat 请求体 */
export const ChatRequestSchema = z.object({
  message: z.string().min(1).max(500),
});

/** POST /api/playback-started — 客户端确认开始播放后上报 */
export const PlaybackStartedSchema = z.object({
  songId: z.string().min(1).max(32),
});

export type ClaudioOutputParsed = z.infer<typeof ClaudioOutputSchema>;
export type ChatRequestParsed = z.infer<typeof ChatRequestSchema>;
export type PlaybackStartedParsed = z.infer<typeof PlaybackStartedSchema>;

/**
 * 校验 play[].id 是否全部属于本轮候选白名单。
 * @param candidateIds 来自 pickCandidates 的子集
 */
export function filterPlayIdsToPool(
  play: { id: string }[],
  candidateIds: ReadonlySet<string>,
): { valid: { id: string; reason?: string }[]; invalid: string[] } {
  const valid: { id: string; reason?: string }[] = [];
  const invalid: string[] = [];
  for (const item of play) {
    if (candidateIds.has(item.id)) {
      valid.push(item);
    } else {
      invalid.push(item.id);
    }
  }
  return { valid, invalid };
}
