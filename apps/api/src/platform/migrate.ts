import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { db, closeDb } from "./db";

/**
 * Minimal forward-only migration runner: applies every `*.sql` file in
 * ./migrations (lexicographic order) exactly once, recording applied names in a
 * `schema_migrations` table. Each file runs inside a transaction. Idempotent and
 * cheap when up to date, so the API calls it on boot; it's also exposed as the
 * `bun run migrate` CLI. Does not close the pool — the caller owns its lifecycle.
 */
const MIGRATIONS_DIR = join(import.meta.dir, "..", "..", "migrations");

export async function runMigrations(): Promise<void> {
  const sql = db();

  await sql`
    create table if not exists schema_migrations (
      name       text primary key,
      applied_at timestamptz not null default now()
    )`;

  const applied = new Set<string>(
    (await sql`select name from schema_migrations`).map((r: { name: string }) => r.name),
  );

  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();

  for (const file of files) {
    if (applied.has(file)) continue;
    const content = await Bun.file(join(MIGRATIONS_DIR, file)).text();
    await sql.begin(async (tx) => {
      await tx.unsafe(content);
      await tx`insert into schema_migrations (name) values (${file})`;
    });
    console.log(`applied ${file}`);
  }

  console.log("migrations up to date");
}

if (import.meta.main) {
  runMigrations()
    .then(() => closeDb())
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
