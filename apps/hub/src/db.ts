import Database from 'better-sqlite3';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { AppConfig } from './config.js';

/** SQLite 连接 + migration；WAL 模式减少写阻塞 */
export function initDb(config: AppConfig): Database.Database {
  const dir = dirname(config.dbPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const db = new Database(config.dbPath);
  db.pragma('journal_mode = WAL');

  const migrationPath = new URL('../migrations/001_init.sql', import.meta.url);
  const sql = readFileSync(migrationPath, 'utf-8');
  db.exec(sql);

  return db;
}

export function getPref(db: Database.Database, key: string): string | null {
  const row = db.prepare('SELECT value FROM prefs WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

export function setPref(db: Database.Database, key: string, value: string): void {
  db.prepare(
    `INSERT INTO prefs (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value);
}
