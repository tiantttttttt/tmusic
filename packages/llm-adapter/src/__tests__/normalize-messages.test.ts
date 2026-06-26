import { describe, it, expect } from 'vitest';
import { normalizeMessages } from '../normalize-messages.js';

describe('normalizeMessages', () => {
  it('merges multiple system messages into one', () => {
    const out = normalizeMessages(
      [
        { role: 'system', content: '人设' },
        { role: 'system', content: '候选池' },
        { role: 'user', content: '来点爵士' },
      ],
      'deepseek',
    );
    expect(out).toHaveLength(2);
    expect(out[0].role).toBe('system');
    expect(out[0].content).toContain('人设');
    expect(out[0].content).toContain('候选池');
    expect(out[1].role).toBe('user');
  });
});
