import type { Track } from '@claudio/shared';
import type Database from 'better-sqlite3';
import { pickFallbackTracks } from '@claudio/track-pool';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { AppConfig } from '../config.js';

/**
 * 4.5 降级链 — LLM 失败 / id 越界 / 池空 时保证电台不哑
 */
export function fallbackFromPool(db: Database.Database, mood?: string, count = 3): Track[] {
  return pickFallbackTracks(db, count, mood);
}

/** 池空时读 playlists.json 快照随机 */
export function fallbackFromPlaylistSnapshot(dataDir: string, count = 3): Track[] {
  const p = join(dataDir, 'playlists.json');
  if (!existsSync(p)) return [];
  try {
    const raw = JSON.parse(readFileSync(p, 'utf-8')) as Track[] | { tracks?: Track[] };
    const tracks = Array.isArray(raw) ? raw : (raw.tracks ?? []);
    if (tracks.length === 0) return [];
    return [...tracks].sort(() => Math.random() - 0.5).slice(0, count);
  } catch {
    return [];
  }
}

export function fallbackSelect(db: Database.Database, config: AppConfig, mood?: string): Track[] {
  const fromPool = fallbackFromPool(db, mood);
  if (fromPool.length > 0) return fromPool;
  return fallbackFromPlaylistSnapshot(config.dataDir);
}
