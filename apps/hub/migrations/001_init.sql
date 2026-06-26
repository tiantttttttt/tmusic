PRAGMA journal_mode=WAL;

CREATE TABLE IF NOT EXISTS track_pool (
  song_id       TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  artists       TEXT NOT NULL,
  album         TEXT,
  source        TEXT,
  playlist_ids  TEXT,
  tags          TEXT,
  available     INTEGER NOT NULL DEFAULT 0,
  fee           INTEGER,
  duration_ms   INTEGER,
  play_count    INTEGER NOT NULL DEFAULT 0,
  skip_count    INTEGER NOT NULL DEFAULT 0,
  last_played_at TEXT,
  added_at      TEXT NOT NULL,
  refreshed_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_track_pool_available ON track_pool(available);
CREATE INDEX IF NOT EXISTS idx_track_pool_last_played ON track_pool(last_played_at);

CREATE TABLE IF NOT EXISTS play_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  song_id    TEXT NOT NULL,
  played_at  TEXT NOT NULL,
  trigger    TEXT NOT NULL,
  skipped    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  role       TEXT NOT NULL,
  content    TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage_log (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  provider          TEXT NOT NULL,
  scene             TEXT NOT NULL,
  prompt_tokens     INTEGER,
  completion_tokens INTEGER,
  tts_chars         INTEGER,
  cost_est          REAL,
  created_at        TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS prefs (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playback_state (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  status          TEXT NOT NULL,
  current_track   TEXT,
  queue           TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
