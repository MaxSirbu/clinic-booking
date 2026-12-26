import { spawn } from "node:child_process";
import { startLocalPostgres } from "./local-postgres.ts";

// Test data may be lost in a power cut, so PostgreSQL does not have to wait for the disk.
const FAST = ["-c", "fsync=off", "-c", "synchronous_commit=off", "-c", "full_page_writes=off"];

// CI brings its own PostgreSQL. On a developer's computer we start one just for the tests.
const external = process.env.TEST_DATABASE_URL;
const local = external ? undefined : await startLocalPostgres("test-postgres", 54330, FAST);

process.env.TEST_DATABASE_URL = external ?? local?.url;
const { prepareTemplate } = await import("../test/support/database.ts");
await prepareTemplate();

const files = process.argv.slice(2);
const runner = spawn(
  process.execPath,
  ["--test", ...(files.length > 0 ? files : ["test/**/*.test.ts"])],
  { stdio: "inherit" },
);
runner.on("exit", async (code) => {
  await local?.stop();
  process.exit(code ?? 1);
});
