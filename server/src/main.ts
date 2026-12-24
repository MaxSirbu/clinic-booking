import { buildApp, type Context } from "./app.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { createPool } from "./db/pool.ts";
import { createMailer } from "./email/mailer.ts";
import { startJobs } from "./jobs.ts";
import { createPaymentProvider } from "./payments/provider.ts";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
await migrate(pool);

const ctx: Context = {
  config,
  pool,
  mailer: createMailer(config),
  payments: createPaymentProvider(config),
  now: () => new Date(),
};
const app = await buildApp(ctx);
const stopJobs = startJobs(ctx);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    await app.close();
    await stopJobs();
    await pool.end();
    process.exit(0);
  });
}

await app.listen({ host: config.host, port: config.port });
console.log(`Listening on http://localhost:${config.port}`);
