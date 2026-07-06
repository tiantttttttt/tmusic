import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runMigrations } from '../db.js';

const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), '../../migrations');
const migration001 = readFileSync(join(migrationsDir, '001_init.sql'), 'utf-8');
const migration002 = readFileSync(join(migrationsDir, '002_llm_usage.sql'), 'utf-8');

function appliedMigrations(db: Database.Database): string[] {
  return (db.prepare('SELECT name FROM schema_migrations ORDER BY name').all() as { name: string }[]).map(
    (r) => r.name,
  );
}

function hasColumn(db: Database.Database, table: string, column: string): boolean {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some(
    (c) => c.name === column,
  );
}

describe('runMigrations', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
  });

  afterEach(() => db.close());

  it('applies all migrations on a fresh database and records them', () => {
    runMigrations(db);
    expect(appliedMigrations(db)).toEqual(['001_init.sql', '002_llm_usage.sql']);
    expect(hasColumn(db, 'usage_log', 'backend')).toBe(true);
  });

  it('is idempotent — running twice applies nothing new', () => {
    runMigrations(db);
    expect(() => runMigrations(db)).not.toThrow();
    expect(appliedMigrations(db)).toEqual(['001_init.sql', '002_llm_usage.sql']);
  });

  it('backfills a legacy fully-migrated database without re-running ALTER TABLE', () => {
    db.exec(migration001);
    db.exec(migration002); // legacy DB: schema present, no schema_migrations table
    expect(() => runMigrations(db)).not.toThrow();
    expect(appliedMigrations(db)).toEqual(['001_init.sql', '002_llm_usage.sql']);
  });

  it('completes a legacy partially-migrated database (only 001 applied)', () => {
    db.exec(migration001); // legacy DB stuck before 002
    expect(hasColumn(db, 'usage_log', 'backend')).toBe(false);
    runMigrations(db);
    expect(appliedMigrations(db)).toEqual(['001_init.sql', '002_llm_usage.sql']);
    expect(hasColumn(db, 'usage_log', 'backend')).toBe(true);
  });
});
