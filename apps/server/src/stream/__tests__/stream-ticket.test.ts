import { describe, it, expect, beforeEach } from 'vitest';
import {
  issueStreamTicket,
  validateStreamTicket,
  clearStreamTicketsForTest,
} from '../stream-ticket.js';

describe('stream-ticket', () => {
  beforeEach(() => {
    clearStreamTicketsForTest();
  });

  it('issues ticket valid for matching track id', () => {
    const ticket = issueStreamTicket('12345');
    expect(validateStreamTicket(ticket, '12345')).toBe(true);
  });

  it('rejects wrong track id', () => {
    const ticket = issueStreamTicket('12345');
    expect(validateStreamTicket(ticket, '99999')).toBe(false);
  });

  it('rejects unknown ticket', () => {
    expect(validateStreamTicket('bad', '12345')).toBe(false);
  });
});
