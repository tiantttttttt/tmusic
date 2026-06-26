import { ClaudioOutputSchema, filterPlayIdsToPool } from '@claudio/shared';
import type { ClaudioOutputParsed } from '@claudio/shared';

/** 从 LLM 原始文本解析 JSON（容忍 markdown 代码块） */
export function extractJson(raw: string): string {
  const trimmed = raw.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) return fence[1].trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1);
  }
  return trimmed;
}

/** Zod 解析 ClaudioOutput */
export function parseClaudioOutput(raw: string): ClaudioOutputParsed {
  const json = extractJson(raw);
  const parsed = JSON.parse(json) as unknown;
  return ClaudioOutputSchema.parse(parsed);
}

/** 白名单校验 play[].id ∈ 候选子集 */
export function validatePlayIds(
  output: ClaudioOutputParsed,
  candidateIds: ReadonlySet<string>,
): ClaudioOutputParsed {
  const { valid } = filterPlayIdsToPool(output.play, candidateIds);
  return { ...output, play: valid };
}
