import type { Track } from '@claudio/shared';
import type { ChatMessage } from '@claudio/llm-adapter';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { pickCandidates } from '@claudio/track-pool';
import type { AppConfig } from '../config.js';

export interface AssembledContext {
  messages: ChatMessage[];
  candidateIds: Set<string>;
  candidates: Track[];
}

function readMd(dir: string, name: string): string {
  const p = join(dir, name);
  if (!existsSync(p)) return '';
  return readFileSync(p, 'utf-8').trim();
}

/**
 * Context 七段组装（Phase 1：1/2/4/5/6 + 时间环境）
 * 输出经 to-messages 合并为一条 system，见 normalizeMessages。
 */
export function assembleRaw(
  config: AppConfig,
  db: Database.Database,
  input: { trigger: string; userInput?: string; mood?: string },
): AssembledContext {
  const dataDir = config.dataDir;

  const persona = readMd(dataDir, 'dj-persona.md');
  const taste = readMd(dataDir, 'taste.md');
  const routines = readMd(dataDir, 'routines.md');
  const moodRules = readMd(dataDir, 'mood-rules.md');

  const recentPlays = db
    .prepare(
      `SELECT song_id, played_at FROM play_log ORDER BY played_at DESC LIMIT 20`,
    )
    .all() as { song_id: string; played_at: string }[];

  const candidates = pickCandidates(db, { mood: input.mood, limit: 60 });
  const candidateIds = new Set(candidates.map((c) => c.id));

  const candidateBlock = candidates
    .map((c) => `- id:${c.id} | ${c.name} | ${c.artists}`)
    .join('\n');

  const systemContent = [
    '【人设】',
    persona,
    '【品味语料】',
    taste,
    '【日常节奏】',
    routines,
    '【情绪规则】',
    moodRules,
    '【当前时间】',
    new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
    '【最近播放】',
    recentPlays.map((p) => p.song_id).join(', ') || '无',
    '【候选曲库 — 只能从此列表选 play[].id】',
    candidateBlock || '（池为空，请先 sync 歌单）',
    '【输出格式】',
    'JSON: { "say", "play": [{"id","reason"}], "reason", "segue?", "search?" }',
  ].join('\n\n');

  const messages: ChatMessage[] = [{ role: 'system', content: systemContent }];

  if (input.userInput) {
    messages.push({ role: 'user', content: input.userInput });
  }

  return { messages, candidateIds, candidates };
}
