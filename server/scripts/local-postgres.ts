import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

/** Starts a real PostgreSQL server for local work, without Docker. Data stays in .data/. */
export async function startLocalPostgres(folder: string, port: number, flags: string[] = []) {
  const databaseDir = fileURLToPath(new URL(`../../.data/${folder}`, import.meta.url));
  const server = new EmbeddedPostgres({
    databaseDir,
    port,
    user: "clinic",
    password: "clinic",
    persistent: true,
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    postgresFlags: flags,
    onLog: () => {},
  });
  if (!existsSync(`${databaseDir}/PG_VERSION`)) await server.initialise();
  await server.start();

  const client = server.getPgClient("postgres");
  await client.connect();
  const found = await client.query("SELECT 1 FROM pg_database WHERE datname = 'clinic'");
  if (found.rowCount === 0) await client.query("CREATE DATABASE clinic");
  await client.end();

  return {
    url: `postgres://clinic:clinic@127.0.0.1:${port}/clinic`,
    stop: () => server.stop(),
  };
}
