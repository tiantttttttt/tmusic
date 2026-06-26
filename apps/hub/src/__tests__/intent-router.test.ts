import { describe, it, expect } from 'vitest';
import { routeIntent } from '../router/intent-router.js';

/** Router 零 token 门禁 — 简单命令不应走 LLM */
describe('intent-router', () => {
  it('routes next command as DIRECT', () => {
    expect(routeIntent('下一首')).toEqual({ kind: 'DIRECT', action: 'next' });
    expect(routeIntent('next')).toEqual({ kind: 'DIRECT', action: 'next' });
  });

  it('routes natural language to LLM', () => {
    expect(routeIntent('放一首我喜欢的歌')).toEqual({ kind: 'LLM' });
  });
});
