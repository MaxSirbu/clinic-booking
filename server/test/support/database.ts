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

const TEMPLATE = "test_template";

function connectTo(name: string) {
  if (!SERVER_URL) throw new Error("Run the tests with `npm test`, which starts PostgreSQL.");
  const url = new URL(SERVER_URL);
  url.pathname = `/${name}`;
  return createPool(url.href);
}

/** Runs once before all tests. Copying a ready database is much faster than migrating each one. */
export async function prepareTemplate() {
  await onServer(`DROP DATABASE IF EXISTS ${TEMPLATE} WITH (FORCE)`);
  await onServer(`CREATE DATABASE ${TEMPLATE}`);
  const pool = connectTo(TEMPLATE);
  await migrate(pool);
  await pool.end();
}

/** Each test file gets its own empty database, so files can run at the same time. */
export async function createTestDatabase(lastMigration?: string) {
  const name = `test_${randomBytes(6).toString("hex")}`;
  const start = lastMigration ? "template0" : TEMPLATE;
  await onServer(`CREATE DATABASE ${name} TEMPLATE ${start} STRATEGY FILE_COPY`);
  const pool = connectTo(name);
  if (lastMigration) await migrate(pool, lastMigration);

  return {
    pool,
    drop: async () => {
      await pool.end();
      await onServer(`DROP DATABASE ${name} WITH (FORCE)`);
    },
  };
}
