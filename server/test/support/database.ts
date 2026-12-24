import { randomBytes } from "node:crypto";
import pg from "pg";
import { migrate } from "../../src/db/migrate.ts";
import { createPool } from "../../src/db/pool.ts";

const SERVER_URL = process.env.TEST_DATABASE_URL;

async function onServer(sql: string) {
  const client = new pg.Client({ connectionString: SERVER_URL });
  await client.connect();
  await client.query(sql);
  await client.end();
}

/** Each test file gets its own empty database, so files can run at the same time. */
export async function createTestDatabase() {
  if (!SERVER_URL) throw new Error("Run the tests with `npm test`, which starts PostgreSQL.");

  const name = `test_${randomBytes(6).toString("hex")}`;
  await onServer(`CREATE DATABASE ${name}`);
  const url = new URL(SERVER_URL);
  url.pathname = `/${name}`;
  const pool = createPool(url.href);
  await migrate(pool);

  return {
    pool,
    drop: async () => {
      await pool.end();
      await onServer(`DROP DATABASE ${name} WITH (FORCE)`);
    },
  };
}
