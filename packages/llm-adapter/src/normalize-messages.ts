/** OpenAI 兼容 messages 格式 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** 各 provider 是否支持 messages 内 system（附录 B.6） */
const PROVIDER_SUPPORTS_SYSTEM: Record<string, boolean> = {
  deepseek: true,
  doubao: true,
  mimo: false,
  openai: true,
};

export function providerSupportsSystemInMessages(provider: string): boolean {
  return PROVIDER_SUPPORTS_SYSTEM[provider.toLowerCase()] ?? true;
}

/**
 * 合并多条 system 为一条 — 避免 DeepSeek 等报
 * messages[1].role must be user or assistant, but got system
 */
export function normalizeMessages(raw: ChatMessage[], provider: string): ChatMessage[] {
  const systemParts = raw.filter((m) => m.role === 'system').map((m) => m.content);
  const dialog = raw.filter((m) => m.role === 'user' || m.role === 'assistant');

  if (systemParts.length === 0) {
    return dialog;
  }

  const mergedSystem = systemParts.join('\n\n');

  if (providerSupportsSystemInMessages(provider)) {
    return [{ role: 'system', content: mergedSystem }, ...dialog];
  }

  // 不支持 system 时：合并进首条 user
  if (dialog.length === 0) {
    return [{ role: 'user', content: mergedSystem }];
  }
  const [first, ...rest] = dialog;
  if (first.role === 'user') {
    return [{ role: 'user', content: `${mergedSystem}\n\n${first.content}` }, ...rest];
  }
  return [{ role: 'user', content: mergedSystem }, ...dialog];
}
