import type { AudioQuality, PlayUrl } from '@claudio/shared';
import type { NeteaseClient } from './client.js';

interface SongUrlData {
  url: string | null;
  fee?: number;
  freeTrialInfo?: unknown;
}

/**
 * GET /song/url — 播放直链有时效，Hub /api/stream 每次实时解析，不缓存。
 * url 为空表示灰色/下架/未购数字专辑等 → track_pool.available=false
 */
export async function getPlayUrl(
  client: NeteaseClient,
  trackId: string,
  quality: AudioQuality = 'standard',
): Promise<PlayUrl> {
  const levelMap: Record<AudioQuality, string> = {
    standard: 'standard',
    exhigh: 'exhigh',
    lossless: 'lossless',
    hires: 'hires',
  };
  const res = await client.get<SongUrlData[]>('/song/url', {
    id: trackId,
    level: levelMap[quality],
  });
  const row = Array.isArray(res.data) ? res.data[0] : undefined;
  const url = row?.url ?? '';
  if (!url) {
    return { url: '' };
  }
  return { url };
}

/** 是否可播 — 建池时批量调用 */
export async function isTrackAvailable(client: NeteaseClient, trackId: string): Promise<boolean> {
  const { url } = await getPlayUrl(client, trackId);
  return url.length > 0;
}
