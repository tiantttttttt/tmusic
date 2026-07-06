import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * 简单内存 rate limit — 每「token + 客户端」10 次/分钟，防刷 LLM。
 * bucket key 含 X-Client-Id（pwa/pet），避免手机与桌宠共用 LOCAL_TOKEN 时互相抢额度。
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimit(maxPerMinute = 10) {
  return async function rateLimit(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    if (!request.url.startsWith('/api/chat') && !request.url.startsWith('/api/playlists/sync')) {
      return;
    }

    const token = (request.headers['x-local-token'] as string) ?? request.ip;
    const clientId = (request.headers['x-client-id'] as string) ?? 'default';
    const key = `${token}:${clientId}`;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + 60_000 };
      buckets.set(key, bucket);
    }
    bucket.count++;
    if (bucket.count > maxPerMinute) {
      await reply.code(429).send({ error: 'Too Many Requests' });
    }
  };
}
