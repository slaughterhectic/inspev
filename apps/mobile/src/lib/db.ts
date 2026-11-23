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
      CREATE TABLE IF NOT EXISTS kv (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    // Queue bookkeeping added later — SQLite has no ADD COLUMN IF NOT EXISTS.
    const cols = await db.getAllAsync<{ name: string }>("PRAGMA table_info(responses)");
    const have = new Set(cols.map((c) => c.name));
    const add = async (name: string, ddl: string) => {
      if (!have.has(name)) await db.execAsync(`ALTER TABLE responses ADD COLUMN ${name} ${ddl}`);
    };
    // 'pending' = will be sent (automatically, with back-off); 'attention' = the
    // server refused it for good — never retried until the inspector acts.
    await add("state", "TEXT NOT NULL DEFAULT 'pending'");
    await add("attempts", "INTEGER NOT NULL DEFAULT 0");
    await add("next_attempt_at", "TEXT");
    await add("last_error", "TEXT");
    await add("error_code", "TEXT");
    return db;
  })();
  return dbPromise;
}

/** Tiny persistent key/value store (JSON values) for app bookkeeping. */
export async function kvGet<T>(key: string, fallback: T): Promise<T> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM kv WHERE key = ?", key);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const db = await getDb();
  await db.runAsync("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)", key, JSON.stringify(value));
}
