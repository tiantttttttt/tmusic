import type Database from 'better-sqlite3';
import { recordPlay } from '@claudio/track-pool';

/** 确认开始播放后写入 play_log 并更新 track_pool 统计 */
export function recordPlaybackStarted(
  db: Database.Database,
  songId: string,
  trigger: string,
): void {
  const recent = db
    .prepare(
      `SELECT played_at FROM play_log WHERE song_id = ? ORDER BY played_at DESC LIMIT 1`,
    )
    .get(songId) as { played_at: string } | undefined;

  if (recent) {
    const elapsed = Date.now() - new Date(recent.played_at).getTime();
    if (elapsed < 3000) return;
  }

  db.prepare(
    `INSERT INTO play_log (song_id, played_at, trigger, skipped) VALUES (?, ?, ?, 0)`,
  ).run(songId, new Date().toISOString(), trigger);
  recordPlay(db, songId);
}

/** 切歌/跳过时，将当前曲目的最近一条 play_log 标为 skipped */
export function markLastPlaySkipped(db: Database.Database, songId: string): void {
  db.prepare(
    `
    UPDATE play_log SET skipped = 1
    WHERE id = (
      SELECT id FROM play_log WHERE song_id = ? AND skipped = 0
      ORDER BY played_at DESC LIMIT 1
    )
  `,
  ).run(songId);
}
