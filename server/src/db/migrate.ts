import { readdir, readFile } from "node:fs/promises";
import { inTransaction, type Pool } from "./pool.ts";

const FOLDER = new URL("../../migrations/", import.meta.url);
const LOCK_ID = 727_001;

/**
 * Applies the migration files that this database has not seen yet, in order.
 * Tests stop at an older one, to see what a newer one does with real data.
 */
export async function migrate(pool: Pool, last = "~"): Promise<string[]> {
  const files = (await readdir(FOLDER))
    .filter((name) => name.endsWith(".sql") && name <= last)
    .sort();

  return inTransaction(pool, async (db) => {
    // Two servers starting together must not run the same migration twice.
    await db.query("SELECT pg_advisory_xact_lock($1)", [LOCK_ID]);
    await db.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations (
         name       text PRIMARY KEY,
         applied_at timestamptz NOT NULL DEFAULT now()
       )`,
    );
    const done = await db.query<{ name: string }>("SELECT name FROM schema_migrations");
    const applied = new Set(done.rows.map((row) => row.name));
    const pending = files.filter((name) => !applied.has(name));

    for (const name of pending) {
      await db.query(await readFile(new URL(name, FOLDER), "utf8"));
      await db.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
    }
    return pending;
  });
}
