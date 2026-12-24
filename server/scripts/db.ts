import { startLocalPostgres } from "./local-postgres.ts";

const server = await startLocalPostgres("postgres", 54329);
console.log(`PostgreSQL is ready: ${server.url}\nPress Ctrl+C to stop it.`);
