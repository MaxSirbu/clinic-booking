import { spawn } from "node:child_process";
import { startLocalPostgres } from "./local-postgres.ts";

// CI brings its own PostgreSQL. On a developer's computer we start one just for the tests.
const external = process.env.TEST_DATABASE_URL;
const local = external ? undefined : await startLocalPostgres("test-postgres", 54330);

const files = process.argv.slice(2);
const runner = spawn(
  process.execPath,
  ["--test", ...(files.length > 0 ? files : ["test/**/*.test.ts"])],
  { stdio: "inherit", env: { ...process.env, TEST_DATABASE_URL: external ?? local?.url } },
);
runner.on("exit", async (code) => {
  await local?.stop();
  process.exit(code ?? 1);
});
