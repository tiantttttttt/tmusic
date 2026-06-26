/** 同 scene 60s 内重复 trigger 去重 — 防 scheduler+chat 双倍 LLM 费用 */
const recent = new Map<string, number>();
const WINDOW_MS = 60_000;

export function shouldSkipDuplicate(scene: string): boolean {
  const key = `${scene}:${Math.floor(Date.now() / WINDOW_MS)}`;
  if (recent.has(key)) return true;
  recent.set(key, Date.now());
  // 清理旧 key
  if (recent.size > 100) {
    const cutoff = Date.now() - WINDOW_MS * 2;
    for (const [k, t] of recent) {
      if (t < cutoff) recent.delete(k);
    }
  }
  return false;
}
