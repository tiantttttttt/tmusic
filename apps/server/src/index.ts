import Fastify from 'fastify';
import cors from '@fastify/cors';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createNeteaseProvider } from '@claudio/music-provider';
import { loadConfig, projectRoot } from './config.js';
import { initDb, getPref } from './db.js';
import { PlaybackQueue } from './queue/playback-queue.js';
import { PlaybackCoordinator } from './coordinator/playback-coordinator.js';
import { registerRoutes } from './api/register.js';
import { createLocalAuth } from './middleware/local-auth.js';
import { createRateLimit } from './middleware/rate-limit.js';
import { traceIdMiddleware } from './middleware/trace-id.js';

/** Claudio Hub — 本地 BFF：音乐、AI、队列、状态的单一真相源 */
async function main(): Promise<void> {
  const config = loadConfig();
  const db = initDb(config);
  const music = createNeteaseProvider({
    baseUrl: config.musicApiBase,
    getCookie: () => getPref(db, 'netease_cookie') ?? config.neteaseCookie ?? undefined,
  });
  const queue = new PlaybackQueue(db);
  const coordinator = new PlaybackCoordinator(queue, db, config, music);
  const startedAt = Date.now();

  const app = Fastify({
    logger: {
      level: 'info',
      redact: ['req.headers["x-local-token"]', 'LLM_API_KEY', '*.cookie'],
    },
  });

  // 仅信任 Tauri 桌宠窗口 + 自定义白名单来源；PWA 走同源 vite proxy，不需要 CORS
  await app.register(cors, {
    origin: config.corsOrigins,
    methods: ['GET', 'POST'],
    allowedHeaders: ['Content-Type', 'X-Local-Token', 'X-Client-Id'],
  });

  app.addHook('onRequest', traceIdMiddleware);
  app.addHook('onRequest', createLocalAuth(config));
  app.addHook('onRequest', createRateLimit());

  const ctx = { config, db, music, queue, coordinator, startedAt };
  registerRoutes(app, ctx);

  // 生产：托管 PWA 静态资源（Step 10）
  if (config.isProduction) {
    const dist = join(projectRoot, 'apps/web/dist');
    if (existsSync(dist)) {
      const fastifyStatic = await import('@fastify/static');
      await app.register(fastifyStatic.default, { root: dist, prefix: '/' });
    }
  }

  await app.listen({ host: config.host, port: config.port });
  app.log.info(`Claudio Hub http://${config.host}:${config.port}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
