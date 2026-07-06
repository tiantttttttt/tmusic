import type { CursorSessionStore } from '@claudio/llm-adapter';
import type Database from 'better-sqlite3';
import { getPref, setPref } from '../db.js';

const PREF_KEY = 'cursor.agent_id';

export function createCursorSessionStore(db: Database.Database): CursorSessionStore {
  return {
    getAgentId(): string | null {
      return getPref(db, PREF_KEY);
    },
    setAgentId(id: string): void {
      setPref(db, PREF_KEY, id);
    },
    clearAgentId(): void {
      db.prepare('DELETE FROM prefs WHERE key = ?').run(PREF_KEY);
    },
  };
}
