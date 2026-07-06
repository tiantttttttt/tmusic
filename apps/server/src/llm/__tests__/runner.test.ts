import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as llmAdapter from '@claudio/llm-adapter';
import type { AppConfig } from '../../config.js';
import { runLlm } from '../runner.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migration001 = readFileSync(join(__dirname, '../../../migrations/001_init.sql'), 'utf-8');
const migration002 = readFileSync(join(__dirname, '../../../migrations/002_llm_usage.sql'), 'utf-8');

const baseConfig: AppConfig = {
  host: '127.0.0.1',
  port: 3000,
  localToken: 't',
  dataDir: './data',
  dbPath: ':memory:',
  musicApiBase: 'http://127.0.0.1:3001',
  defaultPlaylistIds: [],
  isProduction: false,
  llm: {
    mode: 'api',
    backend: 'cursor',
    provider: 'deepseek',
    model: 'deepseek-chat',
    apiKey: 'chat-key',
    baseUrl: 'https://api.deepseek.com/v1',
    cursor: {
      apiKey: 'cursor-key',
      model: 'composer-2.5',
      timeoutMs: 5000,
      fallbackToChat: true,
    },
  },
};

describe('runLlm cursor fallback', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(migration001);
    db.exec(migration002);
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  it('falls back to chat when cursor fails', async () => {
    const completeSpy = vi
      .spyOn(llmAdapter, 'complete')
      .mockRejectedValueOnce(new Error('cursor down'))
      .mockResolvedValueOnce({
        raw: '{"say":"ok","play":[{"id":"1"}],"reason":"fallback"}',
        promptTokens: 1,
        completionTokens: 1,
        backend: 'chat',
      });

    const result = await runLlm(
      baseConfig,
      db,
      [{ role: 'user', content: 'test' }],
      new Set(['1']),
      'chat',
    );

    expect(result?.say).toBe('ok');
    expect(completeSpy).toHaveBeenCalledTimes(2);
    expect(llmAdapter.toChatConfig).toBeDefined();
  });
});
