import Database from 'better-sqlite3';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AppConfig } from './config.js';

const migrationsDir = fileURLToPath(new URL('../migrations', import.meta.url));

/** SQLite 连接 + migration；WAL 模式减少写阻塞 */
export function initDb(config: AppConfig): Database.Database {
  const dir = dirname(config.dbPath);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }

  const db = new Database(config.dbPath);
  db.pragma('journal_mode = WAL');
  runMigrations(db);

  return db;
}

/** 扫描 migrations/*.sql，按文件名顺序执行尚未应用的迁移；已应用的记录在 schema_migrations。 */
export function runMigrations(db: Database.Database): void {
  db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      name       TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    )`,
  );

  backfillLegacy(db);

  const applied = new Set(
    (db.prepare('SELECT name FROM schema_migrations').all() as { name: string }[]).map(
      (r) => r.name,
    ),
  );

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const record = db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)');
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = readFileSync(join(migrationsDir, file), 'utf-8');
    db.exec(sql);
    record.run(file, new Date().toISOString());
  }
}

/**
 * 老库兼容：迁移系统上线前的数据库没有 schema_migrations 记录，直接重跑会因
 * ALTER TABLE 重复列报错。这里按实际 schema 回填一次已应用的迁移，仅在
 * schema_migrations 为空且业务表已存在时触发，之后永不再执行。
 * 迁移系统上线后新增的迁移（003+）只会出现在有记录表的库里，不会走到这里。
 */
function backfillLegacy(db: Database.Database): void {
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM schema_migrations').get() as { c: number };
  if (c > 0) return;
  if (!tableExists(db, 'track_pool')) return; // 全新库，无需回填

  const record = db.prepare(
    'INSERT OR IGNORE INTO schema_migrations (name, applied_at) VALUES (?, ?)',
  );
  const now = new Date().toISOString();
  record.run('001_init.sql', now); // track_pool 存在即证明 001 已应用
  if (columnExists(db, 'usage_log', 'backend')) {
    record.run('002_llm_usage.sql', now); // backend 列存在即证明 002 已应用
  }
}

function tableExists(db: Database.Database, name: string): boolean {
  return !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type='table' AND name=?`).get(name);
}

function columnExists(db: Database.Database, table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  return cols.some((col) => col.name === column);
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
