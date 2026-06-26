import type { Track } from '@claudio/shared';
import type Database from 'better-sqlite3';

export interface PoolTrackInput extends Track {
  source?: string;
  playlistIds?: string[];
  available?: boolean;
  fee?: number;
}

/** 批量 upsert — 每日建池与 sync 共用，按 song_id 去重 */
export function upsertTracks(db: Database.Database, tracks: PoolTrackInput[]): number {
  const stmt = db.prepare(`
    INSERT INTO track_pool (
      song_id, name, artists, album, source, playlist_ids, tags,
      available, fee, duration_ms, play_count, skip_count,
      last_played_at, added_at, refreshed_at
    ) VALUES (
      @song_id, @name, @artists, @album, @source, @playlist_ids, @tags,
      @available, @fee, @duration_ms, 0, 0,
      NULL, @added_at, @refreshed_at
    )
    ON CONFLICT(song_id) DO UPDATE SET
      name = excluded.name,
      artists = excluded.artists,
      album = excluded.album,
      source = excluded.source,
      playlist_ids = excluded.playlist_ids,
      tags = excluded.tags,
      available = excluded.available,
      fee = excluded.fee,
      duration_ms = excluded.duration_ms,
      refreshed_at = excluded.refreshed_at
  `);

  const now = new Date().toISOString();
  let count = 0;
  const runMany = db.transaction((items: PoolTrackInput[]) => {
    for (const t of items) {
      stmt.run({
        song_id: t.id,
        name: t.name,
        artists: t.artists,
        album: t.album ?? null,
        source: t.source ?? 'playlist',
        playlist_ids: JSON.stringify(t.playlistIds ?? []),
        tags: JSON.stringify(t.tags ?? []),
        available: t.available === false ? 0 : 1,
        fee: t.fee ?? null,
        duration_ms: t.durationMs ?? null,
        added_at: now,
        refreshed_at: now,
      });
      count++;
    }
  });
  runMany(tracks);
  return count;
}

/** 更新单条可播性 — song/url 检查后调用 */
export function markAvailability(
  db: Database.Database,
  songId: string,
  available: boolean,
  fee?: number,
): void {
  db.prepare(
    `UPDATE track_pool SET available = ?, fee = ?, refreshed_at = ? WHERE song_id = ?`,
  ).run(available ? 1 : 0, fee ?? null, new Date().toISOString(), songId);
}

export function getPoolStats(db: Database.Database): {
  total: number;
  available: number;
} {
  const total = (db.prepare('SELECT COUNT(*) as c FROM track_pool').get() as { c: number }).c;
  const available = (
    db.prepare('SELECT COUNT(*) as c FROM track_pool WHERE available = 1').get() as { c: number }
  ).c;
  return { total, available };
}

export function isInPool(db: Database.Database, songId: string): boolean {
  const row = db
    .prepare('SELECT 1 FROM track_pool WHERE song_id = ? AND available = 1')
    .get(songId);
  return !!row;
}
