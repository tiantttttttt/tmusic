import type { FastifyInstance } from 'fastify';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import type { MusicProvider } from '@claudio/music-provider';
import { ChatRequestSchema, PlaybackStartedSchema } from '@claudio/shared';
import {
  getPoolStats,
  isInPool,
  upsertTracks,
  checkAvailabilityBatch,
  tracksToPoolInput,
} from '@claudio/track-pool';
import type { AppConfig } from '../config.js';
import type { PlaybackCoordinator } from '../coordinator/playback-coordinator.js';
import type { PlaybackQueue } from '../queue/playback-queue.js';
import { getPref, setPref } from '../db.js';
import { issueStreamTicket } from '../stream/stream-ticket.js';

/** 注入 Hub 各模块实例，供路由 handler 使用 */
export interface HubContext {
  config: AppConfig;
  db: Database.Database;
  music: MusicProvider;
  queue: PlaybackQueue;
  coordinator: PlaybackCoordinator;
  startedAt: number;
}

export function registerRoutes(app: FastifyInstance, ctx: HubContext): void {
  app.get('/health', async () => {
    let musicApi: 'ok' | 'unreachable' = 'ok';
    let neteaseLogin: 'ok' | 'expired' | 'unknown' = 'unknown';
    try {
      neteaseLogin = await ctx.music.getLoginStatus();
    } catch {
      musicApi = 'unreachable';
    }

    const pool = getPoolStats(ctx.db);
    const lastSync = getPref(ctx.db, 'last_pool_sync');
    const status =
      musicApi === 'unreachable' || neteaseLogin === 'expired' ? 'degraded' : 'ok';

    return {
      status,
      hub: 'ok',
      uptimeSec: Math.floor((Date.now() - ctx.startedAt) / 1000),
      musicApi,
      neteaseLogin,
      trackPool: { total: pool.total, available: pool.available, lastSync },
    };
  });

  app.get('/api/now', async () => {
    const snap = ctx.queue.getSnapshot();
    const neteaseLogin =
      getPref(ctx.db, 'netease_login') ?? (await ctx.music.getLoginStatus());
    return { ...snap, neteaseLogin };
  });

  app.get('/api/netease/status', async () => {
    const login = await ctx.music.getLoginStatus();
    setPref(ctx.db, 'netease_login', login === 'ok' ? 'ok' : 'expired');
    const pool = getPoolStats(ctx.db);
    return {
      login,
      trackPool: { total: pool.total, available: pool.available },
      lastSync: getPref(ctx.db, 'last_pool_sync'),
      hasCookie: Boolean(getPref(ctx.db, 'netease_cookie') || ctx.config.neteaseCookie),
    };
  });

  app.post('/api/netease/session', async (request, reply) => {
    const body = request.body as { cookie?: string };
    const cookie = body.cookie?.trim();
    if (!cookie) {
      return reply.code(400).send({ error: 'cookie required' });
    }
    setPref(ctx.db, 'netease_cookie', cookie);
    const login = await ctx.music.getLoginStatus();
    setPref(ctx.db, 'netease_login', login === 'ok' ? 'ok' : 'expired');
    if (login !== 'ok') {
      return reply.code(401).send({ error: 'invalid cookie', neteaseLogin: login });
    }
    return { ok: true, neteaseLogin: 'ok' };
  });

  app.post('/api/next', async () => ctx.coordinator.handle({ type: 'NEXT' }));

  app.post('/api/chat', async (request, reply) => {
    const parsed = ChatRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid request', details: parsed.error.flatten() });
    }
    return ctx.coordinator.handle({
      type: 'CHAT',
      message: parsed.data.message.trim(),
      traceId: request.traceId,
    });
  });

  app.post('/api/playback-started', async (request, reply) => {
    const parsed = PlaybackStartedSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'invalid request', details: parsed.error.flatten() });
    }
    return ctx.coordinator.handle({ type: 'PLAYBACK_STARTED', songId: parsed.data.songId });
  });

  /** 签发 5 分钟 stream ticket（需 Header 鉴权，禁止永久 token 进 audio URL） */
  app.get('/api/stream-ticket', async (request, reply) => {
    const id = (request.query as { id?: string }).id;
    if (!id) return reply.code(400).send({ error: 'id required' });
    if (!isInPool(ctx.db, id)) {
      return reply.code(404).send({ error: 'track not in pool or unavailable' });
    }
    const ticket = issueStreamTicket(id);
    return { ticket, expiresInSec: 300, id };
  });

  /** 302 到网易云直链；id 必须在 track_pool 且 available；鉴权见 stream ticket */
  app.get('/api/stream', async (request, reply) => {
    const id = (request.query as { id?: string }).id;
    if (!id) return reply.code(400).send({ error: 'id required' });
    if (!isInPool(ctx.db, id)) {
      return reply.code(404).send({ error: 'track not in pool or unavailable' });
    }
    try {
      const { url } = await ctx.music.getPlayUrl(id);
      if (!url) return reply.code(404).send({ error: 'play url unavailable' });
      return reply.redirect(url);
    } catch {
      return reply.code(502).send({ error: 'music api error' });
    }
  });

  app.get('/api/playlists', async () => {
    const p = join(ctx.config.dataDir, 'playlists.json');
    if (!existsSync(p)) {
      return { updatedAt: null, playlists: [], tracks: [] };
    }
    const raw = JSON.parse(readFileSync(p, 'utf-8')) as {
      updatedAt?: string;
      playlists?: unknown[];
      tracks?: unknown[];
    };
    return {
      updatedAt: raw.updatedAt ?? null,
      playlists: raw.playlists ?? [],
      tracks: raw.tracks ?? [],
    };
  });

  app.post('/api/playlists/sync', async (_request, reply) => {
    const login = await ctx.music.getLoginStatus();
    if (login !== 'ok') {
      setPref(ctx.db, 'netease_login', 'expired');
      return reply.code(401).send({ error: 'netease login expired', neteaseLogin: 'expired' });
    }
    setPref(ctx.db, 'netease_login', 'ok');

    const playlistIds =
      ctx.config.defaultPlaylistIds.length > 0
        ? ctx.config.defaultPlaylistIds
        : (await ctx.music.getUserPlaylists()).slice(0, 3).map((p) => p.id);

    const allTracks = [];
    const playlists = [];

    for (const pid of playlistIds) {
      const pl = await ctx.music.getPlaylist(pid);
      playlists.push({ id: pl.id, name: pl.name, trackCount: pl.trackCount });
      allTracks.push(...tracksToPoolInput(pl.tracks, pl.id));
    }

    upsertTracks(ctx.db, allTracks);
    await checkAvailabilityBatch(
      ctx.db,
      ctx.music,
      allTracks.map((t) => t.id),
      5,
    );

    const updatedAt = new Date().toISOString();
    writeFileSync(
      join(ctx.config.dataDir, 'playlists.json'),
      JSON.stringify({ updatedAt, playlists, tracks: allTracks }, null, 2),
    );
    setPref(ctx.db, 'last_pool_sync', updatedAt);

    return { ok: true, updatedAt, trackCount: allTracks.length };
  });
}
