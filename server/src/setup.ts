/**
 * Prepares an empty database for a real clinic, from a file that describes it:
 *   npm run setup -- clinic.json
 * No email is sent. The reception gets its link here, and the specialists can ask
 * for theirs on the page "Forgot your password?".
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { loadConfig } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { createPool } from "./db/pool.ts";
import { setUpClinic } from "./setup-clinic.ts";

const file = process.argv[2];
if (!file) throw new Error("Say which file describes the clinic: npm run setup -- clinic.json");
// npm runs this in server/, but the path was written from where the person is.
const path = resolve(process.env.INIT_CWD ?? ".", file);

const config = loadConfig();
const pool = createPool(config.databaseUrl);
try {
  await migrate(pool);
  const link = await setUpClinic(pool, JSON.parse(await readFile(path, "utf8")), config);
  console.log(
    `The clinic is ready. The reception chooses its password here, within 7 days:\n${link}`,
  );
} finally {
  await pool.end();
}
