import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { upsertTracks, pickCandidates } from '../index.js';

const migrationSql = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../../apps/server/migrations/001_init.sql'),
  'utf-8',
);

describe('track-pool', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(migrationSql);
    upsertTracks(db, [
      { id: '1', name: 'Song A', artists: 'Artist', available: true },
      { id: '2', name: 'Song B', artists: 'Artist', available: true },
    ]);
  });

  afterEach(() => db.close());

  it('pickCandidates returns available tracks', () => {
    const c = pickCandidates(db, { limit: 10 });
    expect(c.length).toBe(2);
    expect(c[0].id).toBeDefined();
  });
});
