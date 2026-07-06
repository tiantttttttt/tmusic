import type { ChatMessage } from './normalize-messages.js';
import { completeChat } from './providers/chat/openai-compatible.js';
import { completeViaCursorRest } from './providers/cursor/rest-provider.js';
import type { CursorSessionStore, LLMCompleteResult, UnifiedLLMConfig } from './types.js';

export async function complete(
  config: UnifiedLLMConfig,
  messages: ChatMessage[],
  sessionStore?: CursorSessionStore,
): Promise<LLMCompleteResult> {
  if (config.backend === 'cursor') {
    if (!sessionStore) {
      throw new Error('Cursor backend requires a CursorSessionStore');
    }
    return completeViaCursorRest(config, messages, sessionStore);
  }
  return completeChat(config, messages);
}

/** 构建 chat backend 配置（用于 cursor → chat 降级） */
export function toChatConfig(config: UnifiedLLMConfig): UnifiedLLMConfig {
  return { ...config, backend: 'chat' };
}
