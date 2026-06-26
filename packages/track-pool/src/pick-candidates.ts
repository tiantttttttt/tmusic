import type { Track } from '@claudio/shared';
import type Database from 'better-sqlite3';

export interface PickCriteria {
  mood?: string;
  timeOfDay?: 'morning' | 'afternoon' | 'evening' | 'night';
  limit?: number;
}

interface PoolRow {
  song_id: string;
  name: string;
  artists: string;
  album: string | null;
  tags: string | null;
  duration_ms: number | null;
}

/**
 * 粗筛候选子集 — 注入 Context 第 5 段，LLM 只能从此列表选 id。
 * 策略：available + 少播优先 + 可选 mood/tag 匹配。
 */
export function pickCandidates(db: Database.Database, criteria: PickCriteria = {}): Track[] {
  const limit = Math.min(Math.max(criteria.limit ?? 60, 40), 80);

  // 少播优先：last_played_at NULLS FIRST
  const rows = db
    .prepare(
      `
    SELECT song_id, name, artists, album, tags, duration_ms
    FROM track_pool
    WHERE available = 1
    ORDER BY last_played_at IS NOT NULL, last_played_at ASC
    LIMIT ?
  `,
    )
    .all(limit * 2) as PoolRow[];

  let filtered = rows;

  if (criteria.mood) {
    const mood = criteria.mood.toLowerCase();
    const moodMatched = rows.filter((r) => {
      const tags = parseTags(r.tags);
      return tags.some((t) => t.includes(mood));
    });
    if (moodMatched.length >= 20) {
      filtered = moodMatched;
    }
  }

  return filtered.slice(0, limit).map(rowToTrack);
}

function parseTags(raw: string | null): string[] {
  if (!raw) return [];
  try {
    return JSON.parse(raw) as string[];
  } catch {
    return [];
  }
}

function rowToTrack(r: PoolRow): Track {
  return {
    id: r.song_id,
    name: r.name,
    artists: r.artists,
    album: r.album ?? undefined,
    durationMs: r.duration_ms ?? undefined,
    tags: parseTags(r.tags),
  };
}

/** 规则兜底选曲 — LLM 失败时从子集随机/按 mood */
export function pickFallbackTracks(db: Database.Database, count = 3, mood?: string): Track[] {
  const pool = pickCandidates(db, { mood, limit: 80 });
  if (pool.length === 0) return [];
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}

export function recordPlay(db: Database.Database, songId: string): void {
  db.prepare(
    `UPDATE track_pool SET play_count = play_count + 1, last_played_at = ? WHERE song_id = ?`,
  ).run(new Date().toISOString(), songId);
}
