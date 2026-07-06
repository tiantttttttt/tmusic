import { describe, it, expect } from 'vitest';
import { buildCursorPrompt } from '../prompt-from-messages.js';

describe('buildCursorPrompt', () => {
  it('includes system, user, and JSON output constraint', () => {
    const prompt = buildCursorPrompt([
      { role: 'system', content: '你是 DJ' },
      { role: 'user', content: '来点爵士' },
    ]);

    expect(prompt).toContain('[SYSTEM]');
    expect(prompt).toContain('你是 DJ');
    expect(prompt).toContain('[USER]');
    expect(prompt).toContain('来点爵士');
    expect(prompt).toContain('[OUTPUT]');
    expect(prompt).toContain('仅输出 JSON');
  });

  it('includes assistant history when present', () => {
    const prompt = buildCursorPrompt([
      { role: 'system', content: '人设' },
      { role: 'assistant', content: '{"say":"hi"}' },
      { role: 'user', content: '下一首' },
    ]);

    expect(prompt).toContain('[ASSISTANT_HISTORY]');
    expect(prompt).toContain('{"say":"hi"}');
  });
});
