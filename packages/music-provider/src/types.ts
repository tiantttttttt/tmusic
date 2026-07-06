import type { AudioQuality, PlayUrl, Playlist, PlaylistMeta, Track } from '@claudio/shared';

/**
 * 音乐源抽象 — Phase 1 仅网易云实现；换源时新增 provider 即可。
 */
export interface MusicProviderConfig {
  baseUrl: string;
  getCookie?: () => string | undefined;
}

export interface MusicProvider {
  search(keyword: string, limit?: number): Promise<Track[]>;
  getPlaylist(id: string): Promise<Playlist>;
  getUserPlaylists(): Promise<PlaylistMeta[]>;
  getPlayUrl(trackId: string, quality?: AudioQuality): Promise<PlayUrl>;
  getLyric(trackId: string): Promise<string>;
  getLoginStatus(): Promise<'ok' | 'expired' | 'unknown'>;
}

export interface NeteaseApiResponse<T = unknown> {
  code: number;
  data?: T;
  result?: T;
}
