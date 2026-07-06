/** Router 分流 — 简单音乐命令零 token，不调用 LLM */

export type RouterResult =
  | { kind: 'DIRECT'; action: 'next' | 'pause' | 'resume' }
  | { kind: 'RULE'; mood?: string }
  | { kind: 'LLM' };

const NEXT_RE = /^(下一首|next|skip)$/i;
const PAUSE_RE = /^(暂停|pause)$/i;
const RESUME_RE = /^(继续|播放|resume|play)$/i;

const MOOD_KEYWORDS: Record<string, string> = {
  爵士: 'relax',
  轻松: 'relax',
  专注: 'focus',
  活力: 'energy',
  安静: 'melancholy',
};

export function routeIntent(message: string): RouterResult {
  const trimmed = message.trim();

  if (NEXT_RE.test(trimmed)) return { kind: 'DIRECT', action: 'next' };
  if (PAUSE_RE.test(trimmed)) return { kind: 'DIRECT', action: 'pause' };
  if (RESUME_RE.test(trimmed)) return { kind: 'DIRECT', action: 'resume' };

  // 短句且无明确 mood → 仍走 LLM；有 mood 关键词可走规则（可选）
  if (trimmed.length <= 8) {
    for (const [word, mood] of Object.entries(MOOD_KEYWORDS)) {
      if (trimmed.includes(word)) {
        return { kind: 'RULE', mood };
      }
    }
  }

  return { kind: 'LLM' };
}
