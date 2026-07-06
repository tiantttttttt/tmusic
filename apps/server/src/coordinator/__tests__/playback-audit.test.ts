import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { recordPlaybackStarted, markLastPlaySkipped } from '../playback-audit.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migration = readFileSync(join(__dirname, '../../../migrations/001_init.sql'), 'utf-8');

describe('playback-audit', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(migration);
    db.prepare(
      `INSERT INTO track_pool (song_id, name, artists, available, play_count, added_at, refreshed_at)
       VALUES ('1', 'Test', 'Artist', 1, 0, datetime('now'), datetime('now'))`,
    ).run();
  });

  afterEach(() => {
    db.close();
  });

  it('writes play_log only on playback started', () => {
    const count = db.prepare(`SELECT COUNT(*) as c FROM play_log`).get() as { c: number };
    expect(count.c).toBe(0);
    recordPlaybackStarted(db, '1', 'chat');
    const after = db.prepare(`SELECT COUNT(*) as c FROM play_log`).get() as { c: number };
    expect(after.c).toBe(1);
  });

  it('updates track_pool play_count on playback started', () => {
    recordPlaybackStarted(db, '1', 'chat');
    const row = db.prepare(`SELECT play_count FROM track_pool WHERE song_id = '1'`).get() as {
      play_count: number;
    };
    expect(row.play_count).toBe(1);
  });

  it('marks last play as skipped', () => {
    recordPlaybackStarted(db, '1', 'chat');
    markLastPlaySkipped(db, '1');
    const row = db.prepare(`SELECT skipped FROM play_log WHERE song_id = '1'`).get() as {
      skipped: number;
    };
    expect(row.skipped).toBe(1);
  });
});
