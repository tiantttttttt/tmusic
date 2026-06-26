import type { MusicProvider } from '@claudio/music-provider';
import type Database from 'better-sqlite3';
import type { PoolTrackInput } from './upsert.js';
import { markAvailability } from './upsert.js';

/**
 * 批量检查可播性 — VIP 账号下多数可播；灰色/下架/数字专辑 url 为空。
 * 建池时调用，避免 LLM 选中不可播曲目。
 */
export async function checkAvailabilityBatch(
  db: Database.Database,
  provider: MusicProvider,
  songIds: string[],
  concurrency = 5,
): Promise<void> {
  for (let i = 0; i < songIds.length; i += concurrency) {
    const batch = songIds.slice(i, i + concurrency);
    await Promise.all(
      batch.map(async (id) => {
        try {
          const { url } = await provider.getPlayUrl(id);
          markAvailability(db, id, url.length > 0);
        } catch {
          markAvailability(db, id, false);
        }
      }),
    );
  }
}

/** 从 Playlist tracks 转为 pool 输入 */
export function tracksToPoolInput(
  tracks: PoolTrackInput[],
  playlistId: string,
): PoolTrackInput[] {
  return tracks.map((t) => ({
    ...t,
    playlistIds: [...new Set([...(t.playlistIds ?? []), playlistId])],
    source: 'playlist',
  }));
}
