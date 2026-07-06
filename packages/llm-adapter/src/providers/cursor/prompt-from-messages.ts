import type { ChatMessage } from '../../normalize-messages.js';

const OUTPUT_BLOCK = `[OUTPUT]
仅输出 JSON，不要调用工具。play[].id 必须来自候选列表。
格式: { "say", "play": [{"id","reason"}], "reason", "segue?", "search?" }`;

/** 将 ChatMessage[] 转为 Cursor Agent prompt.text */
export function buildCursorPrompt(messages: ChatMessage[]): string {
  const systemParts = messages.filter((m) => m.role === 'system').map((m) => m.content);
  const userParts = messages.filter((m) => m.role === 'user').map((m) => m.content);
  const assistantParts = messages.filter((m) => m.role === 'assistant').map((m) => m.content);

  const sections: string[] = [];

  if (systemParts.length > 0) {
    sections.push(`[SYSTEM]\n${systemParts.join('\n\n')}`);
  }

  if (assistantParts.length > 0) {
    sections.push(`[ASSISTANT_HISTORY]\n${assistantParts.join('\n\n')}`);
  }

  if (userParts.length > 0) {
    sections.push(`[USER]\n${userParts.join('\n\n')}`);
  }

  sections.push(OUTPUT_BLOCK);

  return sections.join('\n\n');
}
