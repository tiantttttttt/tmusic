import { describe, expect, it } from 'vitest';
import { createWebTokenStorage, createMemoryTokenStorage } from '../token-storage.js';

describe('createWebTokenStorage', () => {
  it('reads/writes through the given StorageLike under a fixed key', () => {
    const backing = new Map<string, string>();
    const storage = createWebTokenStorage({
      getItem: (key) => backing.get(key) ?? null,
      setItem: (key, value) => {
        backing.set(key, value);
      },
    });

    expect(storage.get()).toBe('');
    storage.set('abc123');
    expect(storage.get()).toBe('abc123');
    expect(backing.get('claudio_token')).toBe('abc123');
  });

  it('supports a custom storage key', () => {
    const backing = new Map<string, string>();
    const storage = createWebTokenStorage(
      {
        getItem: (key) => backing.get(key) ?? null,
        setItem: (key, value) => backing.set(key, value),
      },
      'custom_key',
    );

    storage.set('xyz');
    expect(backing.get('custom_key')).toBe('xyz');
  });
});

describe('createMemoryTokenStorage', () => {
  it('starts with the given initial value and is mutable', () => {
    const storage = createMemoryTokenStorage('initial');
    expect(storage.get()).toBe('initial');
    storage.set('changed');
    expect(storage.get()).toBe('changed');
  });
});
