import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AppConfig } from '../config.js';
import { validateStreamTicket } from '../stream/stream-ticket.js';

const PUBLIC_PATHS = new Set(['/health', '/health/']);

/** 校验 X-Local-Token；/health 与静态资源豁免；/api/stream 仅用短时 ticket */
export function createLocalAuth(config: AppConfig) {
  return async function localAuth(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const path = request.url.split('?')[0] ?? '';
    if (PUBLIC_PATHS.has(path)) return;
    if (request.method === 'GET' && !path.startsWith('/api') && !path.startsWith('/cache')) {
      return;
    }

    if (path === '/api/stream') {
      const q = request.query as { id?: string; ticket?: string; token?: string };
      if (q.token) {
        await reply.code(401).send({
          error: 'Unauthorized',
          message: 'Use /api/stream-ticket + ticket query param; do not pass LOCAL_TOKEN in URL',
        });
        return;
      }
      const { id, ticket } = q;
      if (!id || !ticket || !validateStreamTicket(ticket, id)) {
        await reply.code(401).send({ error: 'Unauthorized', message: 'Invalid or expired stream ticket' });
      }
      return;
    }

    const headerToken = request.headers['x-local-token'];
    const token = typeof headerToken === 'string' ? headerToken : '';

    if (token.length === 0 || token !== config.localToken) {
      await reply.code(401).send({ error: 'Unauthorized', message: 'Invalid or missing X-Local-Token' });
    }
  };
}
