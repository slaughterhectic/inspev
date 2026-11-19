import * as SQLite from "expo-sqlite";

/**
 * Local SQLite store, opened once. `ordens` caches the OSes assigned to this
 * device (the worklist); `templates` caches the checklists those OSes reference
 * so the fill screen works offline; `responses` queues filled inspections until
 * they sync (synced=0 = pending); `drafts` holds in-progress fills (saved per
 * stage) so a half-done inspection survives the app closing. All hold the
 * domain object as JSON — the richer question/answer shapes (photoSlots,
 * groupKey, texto_livre, …) live inside that JSON, so this schema itself didn't
 * need to change from the earlier INSPEC version.
 */
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  dbPromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync("inspev.db");
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS ordens (
        id        TEXT PRIMARY KEY,
        data      TEXT NOT NULL,
        cached_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS templates (
        id        TEXT PRIMARY KEY,
        data      TEXT NOT NULL,
        cached_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS responses (
        id         TEXT PRIMARY KEY,
        data       TEXT NOT NULL,
        synced     INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS drafts (
        id         TEXT PRIMARY KEY,
        data       TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    return db;
  })();
  return dbPromise;
}
