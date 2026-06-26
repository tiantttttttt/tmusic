import type { Track } from '@claudio/shared';
import type { NeteaseClient } from './client.js';

interface SearchSong {
  id: number;
  name: string;
  artists: { name: string }[];
  album?: { name: string; picUrl?: string };
  duration?: number;
}

/** GET /search — 探索新歌通道与手动搜歌 */
export async function searchTracks(
  client: NeteaseClient,
  keyword: string,
  limit = 10,
): Promise<Track[]> {
  const res = await client.get<{ songs?: SearchSong[] }>('/search', {
    keywords: keyword,
    type: 1,
    limit,
  });
  const songs = res.result?.songs ?? (res as { result?: { songs?: SearchSong[] } }).result?.songs ?? [];
  return songs.map(mapSong);
}

function mapSong(s: SearchSong): Track {
  return {
    id: String(s.id),
    name: s.name,
    artists: s.artists?.map((a) => a.name).join(' / ') ?? '',
    album: s.album?.name,
    durationMs: s.duration,
    coverUrl: s.album?.picUrl,
  };
}

export { mapSong };
