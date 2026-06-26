/**
 * 曲目元数据 — Hub、PWA、music-provider 共用。
 * id 为网易云 songId 字符串，必须由 track_pool 或 API 返回，禁止 LLM 编造。
 */
export interface Track {
  id: string;
  name: string;
  artists: string;
  album?: string;
  durationMs?: number;
  coverUrl?: string;
  tags?: string[];
}

/** 播放直链及过期时间（网易云 URL 有时效，不可长期缓存） */
export interface PlayUrl {
  url: string;
  expireAt?: string;
}

/** 音质档位，Phase 1 默认 standard */
export type AudioQuality = 'standard' | 'exhigh' | 'lossless' | 'hires';

/** 歌单摘要（列表页） */
export interface PlaylistMeta {
  id: string;
  name: string;
  trackCount: number;
  coverUrl?: string;
}

/** 歌单详情（含曲目列表） */
export interface Playlist extends PlaylistMeta {
  tracks: Track[];
}
