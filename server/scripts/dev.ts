/** `npm run dev`: PostgreSQL, the API and the website, all with one command. */
import { spawn } from "node:child_process";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";
import { startLocalPostgres } from "./local-postgres.ts";

const DB_PORT = 54329;
const root = fileURLToPath(new URL("../..", import.meta.url));

const isOpen = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => resolve(true)).once("error", () => resolve(false));
    socket.unref();
  });

// It may already be running, from Docker or from `npm run db`.
if (!process.env.DATABASE_URL && !(await isOpen(DB_PORT))) {
  await startLocalPostgres("postgres", DB_PORT);
}

// The API's port is fixed here, because the website's proxy points to it.
const env = { APP_URL: "http://localhost:5173", ...process.env, PORT: "3000" };
const node = (args: string[], cwd: string) =>
  spawn(process.execPath, args, { cwd, env, stdio: "inherit" });

const running = [
  node(["--watch", "src/main.ts"], `${root}/server`),
  node([`${root}/node_modules/vite/bin/vite.js`], `${root}/web`),
];
for (const child of running) child.on("exit", (code) => process.exit(code ?? 0));
process.on("exit", () => {
  for (const child of running) child.kill();
});
