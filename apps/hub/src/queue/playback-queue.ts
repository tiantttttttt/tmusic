import type { PlaybackSnapshot, PlaybackStatus, QueueItem, Track } from '@claudio/shared';
import type Database from 'better-sqlite3';

/** Hub 内存播放队列 — 单一真相源的一部分，mutating 仅经 Coordinator 调用 */
export class PlaybackQueue {
  private status: PlaybackStatus = 'idle';
  private currentTrack: Track | null = null;
  private queue: QueueItem[] = [];
  private lastSay?: string;

  constructor(private readonly db: Database.Database) {
    this.restoreFromDb();
  }

  getSnapshot(): PlaybackSnapshot {
    return {
      status: this.status,
      currentTrack: this.currentTrack,
      queue: [...this.queue],
      lastSay: this.lastSay,
    };
  }

  /** 将 LLM 选中的曲目入队 */
  enqueueTracks(tracks: Track[]): void {
    for (const track of tracks) {
      this.queue.push({ type: 'track', track });
    }
    this.persist();
  }

  /** 若当前无播放，取队首并开始 */
  ensurePlaying(): PlaybackSnapshot {
    if (!this.currentTrack && this.queue.length > 0) {
      const next = this.queue.shift()!;
      if (next.type === 'track' && next.track) {
        this.currentTrack = next.track;
        this.status = 'playing';
      }
    }
    this.persist();
    return this.getSnapshot();
  }

  /** 下一首 — 队空则 status=idle */
  next(): PlaybackSnapshot {
    if (this.queue.length === 0) {
      this.currentTrack = null;
      this.status = 'idle';
      this.persist();
      return this.getSnapshot();
    }
    const item = this.queue.shift()!;
    if (item.type === 'track' && item.track) {
      this.currentTrack = item.track;
      this.status = 'playing';
    }
    this.persist();
    return this.getSnapshot();
  }

  skip(_reason: string): PlaybackSnapshot {
    return this.next();
  }

  setLastSay(say: string): void {
    this.lastSay = say;
  }

  pause(): void {
    if (this.status === 'playing') this.status = 'paused';
    this.persist();
  }

  resume(): void {
    if (this.status === 'paused') this.status = 'playing';
    this.persist();
  }

  /** 重启恢复：有队列则 paused，等 PWA 用户手势 RESUME */
  private restoreFromDb(): void {
    const row = this.db
      .prepare('SELECT status, current_track, queue FROM playback_state WHERE id = 1')
      .get() as { status: string; current_track: string | null; queue: string } | undefined;

    if (!row) return;

    this.status = row.status as PlaybackStatus;
    this.currentTrack = row.current_track ? (JSON.parse(row.current_track) as Track) : null;
    this.queue = JSON.parse(row.queue) as QueueItem[];
  }

  persist(): void {
    this.db
      .prepare(
        `
      INSERT INTO playback_state (id, status, current_track, queue, updated_at)
      VALUES (1, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        status = excluded.status,
        current_track = excluded.current_track,
        queue = excluded.queue,
        updated_at = excluded.updated_at
    `,
      )
      .run(
        this.status,
        this.currentTrack ? JSON.stringify(this.currentTrack) : null,
        JSON.stringify(this.queue),
        new Date().toISOString(),
      );
  }
}
