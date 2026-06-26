import type { Track } from './track.js';

/**
 * LLM 结构化输出 — Claudio 每轮节目的核心契约。
 * @see 设计方案 4.1
 */
export interface PlayItem {
  /** 必须来自本轮 Context 注入的候选子集 */
  id: string;
  reason?: string;
}

export interface ClaudioOutput {
  /** 口播文案，Phase 2 送 TTS；Phase 1 仅写日志 */
  say: string;
  play: PlayItem[];
  reason: string;
  segue?: string;
  /** 探索新歌：Hub 调 search 解析真实 id 后再入队 */
  search?: string;
}

/** Hub 内存中的播放快照，通过 /api/now 与 WS 下发给 PWA */
export type PlaybackStatus = 'idle' | 'playing' | 'paused' | 'speaking';

export interface QueueItem {
  type: 'track' | 'speech';
  track?: Track;
  /** TTS 缓存路径或文案 hash，Phase 2 */
  speechUrl?: string;
  say?: string;
}

export interface PlaybackSnapshot {
  status: PlaybackStatus;
  currentTrack: Track | null;
  queue: QueueItem[];
  /** 最近一次 say（调试用） */
  lastSay?: string;
}
