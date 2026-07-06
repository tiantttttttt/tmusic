import type { PlaybackSnapshot } from '@claudio/shared';

/** Coordinator 接受的命令 — 所有 mutating 操作的唯一入口类型 */
export type PlaybackCommand =
  | { type: 'NEXT' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'CHAT'; message: string; scene?: string; traceId?: string }
  | { type: 'SKIP'; reason: string }
  | { type: 'AUDIO_ERROR'; songId: string }
  | { type: 'PLAYBACK_STARTED'; songId: string }
  | { type: 'SCHEDULER'; scene: string };

export interface ChatPipelineResult extends PlaybackSnapshot {
  say: string;
  reason: string;
}
