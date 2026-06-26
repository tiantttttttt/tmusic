import type { Playlist, PlaylistMeta, Track } from '@claudio/shared';
import type { NeteaseClient } from './client.js';

interface PlaylistDetail {
  id: number;
  name: string;
  coverImgUrl?: string;
  trackCount: number;
  tracks?: Array<{
    id: number;
    name: string;
    ar?: { name: string }[];
    al?: { name: string; picUrl?: string };
    dt?: number;
  }>;
}

interface UserPlaylistItem {
  id: number;
  name: string;
  coverImgUrl?: string;
  trackCount: number;
}

/** 歌单详情 — sync 时写入 track_pool 与 playlists.json */
export async function getPlaylist(client: NeteaseClient, id: string): Promise<Playlist> {
  const res = await client.get<unknown>('/playlist/detail', { id });
  const body = res as { playlist?: PlaylistDetail };
  const detail = body.playlist;
  if (!detail) {
    throw new Error(`Playlist ${id} not found`);
  }
  const tracks: Track[] = (detail.tracks ?? []).map((t: NonNullable<PlaylistDetail['tracks']>[number]) => ({
    id: String(t.id),
    name: t.name,
    artists: t.ar?.map((a: { name: string }) => a.name).join(' / ') ?? '',
    album: t.al?.name,
    durationMs: t.dt,
    coverUrl: t.al?.picUrl,
  }));
  return {
    id: String(detail.id),
    name: detail.name,
    trackCount: detail.trackCount ?? tracks.length,
    coverUrl: detail.coverImgUrl,
    tracks,
  };
}

/** 当前登录用户的歌单列表 */
export async function getUserPlaylists(client: NeteaseClient): Promise<PlaylistMeta[]> {
  const res = await client.get<unknown>('/user/playlist');
  const list = (res as { playlist?: UserPlaylistItem[] }).playlist ?? [];
  return list.map((p: UserPlaylistItem) => ({
    id: String(p.id),
    name: p.name,
    trackCount: p.trackCount,
    coverUrl: p.coverImgUrl,
  }));
}
