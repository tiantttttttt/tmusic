import { describe, it, expect } from 'vitest';
import { ChatRequestSchema, PlaybackStartedSchema } from '../claudio-output.schema.js';

describe('request schemas', () => {
  it('ChatRequestSchema rejects empty message', () => {
    expect(ChatRequestSchema.safeParse({ message: '' }).success).toBe(false);
  });

  it('ChatRequestSchema rejects overlong message', () => {
    expect(ChatRequestSchema.safeParse({ message: 'x'.repeat(501) }).success).toBe(false);
  });

  it('ChatRequestSchema accepts valid message', () => {
    const r = ChatRequestSchema.safeParse({ message: '来点爵士' });
    expect(r.success).toBe(true);
  });

  it('PlaybackStartedSchema requires songId', () => {
    expect(PlaybackStartedSchema.safeParse({}).success).toBe(false);
    expect(PlaybackStartedSchema.safeParse({ songId: '123' }).success).toBe(true);
  });
});
