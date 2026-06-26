import { randomUUID } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    traceId: string;
  }
}

/** 全链路 traceId — 日志与 Settings 排错用 */
export async function traceIdMiddleware(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const incoming = request.headers['x-trace-id'];
  request.traceId =
    typeof incoming === 'string' && incoming.length > 0 ? incoming : randomUUID();
  reply.header('X-Trace-Id', request.traceId);
}
