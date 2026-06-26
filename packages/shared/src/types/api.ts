import type { PlaybackSnapshot } from './claudio-output.js';
import type { PlaylistMeta, Track } from './track.js';

/** REST API 请求/响应类型 — PWA api/client 与 Hub 路由对齐 */

export interface ChatRequest {
  message: string;
}

export interface ChatResponse extends PlaybackSnapshot {
  say: string;
  reason: string;
}

export interface HealthResponse {
  status: 'ok' | 'degraded' | 'down';
  hub: string;
  uptimeSec: number;
  musicApi?: 'ok' | 'unreachable';
  neteaseLogin?: 'ok' | 'expired' | 'unknown';
  trackPool?: {
    total: number;
    available: number;
    lastSync: string | null;
  };
}

export interface PlaylistsSnapshot {
  updatedAt: string | null;
  playlists: PlaylistMeta[];
  tracks: Track[];
}

/** WebSocket /stream 事件（Phase 2 全量使用） */
export type StreamEvent =
  | { type: 'NOW_PLAYING'; data: PlaybackSnapshot }
  | { type: 'QUEUE_UPDATED'; data: { queue: PlaybackSnapshot['queue'] } }
  | { type: 'SPEAKING_START' | 'SPEAKING_END' }
  | { type: 'RESUME_REQUIRED'; reason: 'hub_restart' | 'scheduler' }
  | { type: 'ERROR'; code: string; message: string };
