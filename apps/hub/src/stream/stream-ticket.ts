import { randomBytes } from 'node:crypto';

interface TicketEntry {
  trackId: string;
  expiresAt: number;
}

const tickets = new Map<string, TicketEntry>();

const DEFAULT_TTL_MS = 5 * 60 * 1000;

/** 签发短时 stream ticket（供 /api/stream?id=&ticket=，禁止永久 LOCAL_TOKEN 进 URL） */
export function issueStreamTicket(trackId: string, ttlMs = DEFAULT_TTL_MS): string {
  purgeExpired();
  const ticket = randomBytes(24).toString('hex');
  tickets.set(ticket, { trackId, expiresAt: Date.now() + ttlMs });
  return ticket;
}

/** 校验 ticket 与 trackId 匹配且未过期 */
export function validateStreamTicket(ticket: string, trackId: string): boolean {
  const entry = tickets.get(ticket);
  if (!entry) return false;
  if (entry.expiresAt < Date.now()) {
    tickets.delete(ticket);
    return false;
  }
  return entry.trackId === trackId;
}

function purgeExpired(): void {
  const now = Date.now();
  for (const [key, entry] of tickets) {
    if (entry.expiresAt < now) tickets.delete(key);
  }
}

/** 测试用：清空 ticket 存储 */
export function clearStreamTicketsForTest(): void {
  tickets.clear();
}
