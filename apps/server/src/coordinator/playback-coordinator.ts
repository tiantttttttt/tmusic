import type { MusicProvider } from '@claudio/music-provider';
import type { Track } from '@claudio/shared';
import type Database from 'better-sqlite3';
import type { AppConfig } from '../config.js';
import { markLastPlaySkipped, recordPlaybackStarted } from './playback-audit.js';
import { assembleRaw } from '../context/assemble-raw.js';
import { compressForLLM } from '../context/compress.js';
import { fallbackSelect } from '../fallback/fallback-chain.js';
import { runLlm } from '../llm/runner.js';
import { routeIntent } from '../router/intent-router.js';
import { PlaybackQueue } from '../queue/playback-queue.js';
import { shouldSkipDuplicate } from './dedupe.js';
import type { ChatPipelineResult, PlaybackCommand } from './types.js';

/** 简易 async mutex — 串行化所有 mutating 操作 */
class AsyncMutex {
  private chain: Promise<void> = Promise.resolve();

  runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn);
    this.chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

type StateListener = (event: { type: string; data?: unknown }) => void;

/**
 * 播放协调器 — Hub 单一真相源的写入入口。
 * chat / next / scheduler 均经 handle()，避免竞态。
 */
export class PlaybackCoordinator {
  private readonly mutex = new AsyncMutex();
  private listeners: StateListener[] = [];

  constructor(
    private readonly queue: PlaybackQueue,
    private readonly db: Database.Database,
    private readonly config: AppConfig,
    private readonly music: MusicProvider,
  ) {}

  on(listener: StateListener): void {
    this.listeners.push(listener);
  }

  private emit(type: string, data?: unknown): void {
    for (const l of this.listeners) l({ type, data });
  }

  handle(command: PlaybackCommand): Promise<unknown> {
    return this.mutex.runExclusive(async () => {
      switch (command.type) {
        case 'NEXT':
        case 'SKIP':
        case 'AUDIO_ERROR':
          return this.handleNext(true);
        case 'PAUSE':
          this.queue.pause();
          return this.queue.getSnapshot();
        case 'RESUME':
          this.queue.resume();
          return this.queue.ensurePlaying();
        case 'PLAYBACK_STARTED':
          return this.handlePlaybackStarted(command.songId);
        case 'CHAT':
          return this.handleChat(command.message, command.scene ?? 'chat');
        case 'SCHEDULER':
          if (shouldSkipDuplicate(command.scene)) {
            return this.queue.getSnapshot();
          }
          return this.handleChat('', command.scene);
        default:
          return this.queue.getSnapshot();
      }
    });
  }

  private handleNext(markSkipped: boolean) {
    return this.bootstrapNext(markSkipped);
  }

  /** 队列为空时从 track_pool 降级选曲，避免「暂无播放」 */
  private async bootstrapNext(markSkipped: boolean) {
    const prev = this.queue.getSnapshot().currentTrack;
    let snap = this.queue.next();

    if (!snap.currentTrack) {
      const tracks = fallbackSelect(this.db, this.config);
      for (const track of tracks) {
        const { url } = await this.music.getPlayUrl(track.id);
        if (!url) continue;
        this.queue.enqueueTracks([track]);
      }
      snap = this.queue.ensurePlaying();
    }

    if (markSkipped && prev) {
      markLastPlaySkipped(this.db, prev.id);
    }
    this.emit('NOW_PLAYING', snap);
    return snap;
  }

  private handlePlaybackStarted(songId: string) {
    const current = this.queue.getSnapshot().currentTrack;
    if (!current || current.id !== songId) {
      return { ok: false, reason: 'not_current_track' };
    }
    recordPlaybackStarted(this.db, songId, 'playback');
    return { ok: true };
  }

  private async handleChat(message: string, scene: string): Promise<ChatPipelineResult> {
    if (message) {
      this.db.prepare(`INSERT INTO messages (role, content, created_at) VALUES (?, ?, ?)`).run(
        'user',
        message,
        new Date().toISOString(),
      );
    }

    const routed = message ? routeIntent(message) : { kind: 'LLM' as const };

    if (routed.kind === 'DIRECT') {
      if (routed.action === 'next') this.queue.next();
      if (routed.action === 'pause') this.queue.pause();
      if (routed.action === 'resume') this.queue.ensurePlaying();
      const snap = this.queue.getSnapshot();
      return { ...snap, say: '', reason: 'direct command' };
    }

    if (routed.kind === 'RULE') {
      const tracks = fallbackSelect(this.db, this.config, routed.mood);
      await this.enqueueResolvedTracks(tracks, scene);
      const snap = this.queue.ensurePlaying();
      return { ...snap, say: '', reason: 'rule pick' };
    }

    let ctx = assembleRaw(this.config, this.db, {
      trigger: scene,
      userInput: message,
    });
    ctx = compressForLLM(ctx);

    const llmResult = await runLlm(this.config, this.db, ctx.messages, ctx.candidateIds, scene);

    let say = '';
    let reason = 'fallback';
    let tracks: Track[] = [];

    if (llmResult && llmResult.play.length > 0) {
      say = llmResult.say;
      reason = llmResult.reason;
      tracks = await this.resolvePlayItems(llmResult.play, ctx.candidates);
    }

    if (tracks.length === 0) {
      tracks = fallbackSelect(this.db, this.config);
      reason = 'fallback after llm';
    }

    await this.enqueueResolvedTracks(tracks, scene);
    if (say) this.queue.setLastSay(say);

    const snap = this.queue.ensurePlaying();
    this.emit('NOW_PLAYING', snap);
    return { ...snap, say, reason };
  }

  private async resolvePlayItems(
    play: { id: string }[],
    candidates: Track[],
  ): Promise<Track[]> {
    const map = new Map(candidates.map((c) => [c.id, c]));
    const resolved: Track[] = [];
    for (const p of play) {
      let track = map.get(p.id);
      if (!track) continue;
      const { url } = await this.music.getPlayUrl(p.id);
      if (!url) continue;
      resolved.push(track);
    }
    return resolved;
  }

  private async enqueueResolvedTracks(tracks: Track[], _trigger: string): Promise<void> {
    for (const track of tracks) {
      const { url } = await this.music.getPlayUrl(track.id);
      if (!url) continue;
      this.queue.enqueueTracks([track]);
    }
  }
}
