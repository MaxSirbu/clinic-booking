import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import Fastify from "fastify";
import { catalogRoutes } from "./catalog/routes.ts";
import type { Config } from "./config.ts";
import type { Pool } from "./db/pool.ts";
import { handleError } from "./errors.ts";
import { schedulingRoutes } from "./scheduling/routes.ts";

/** Everything a route needs. Tests pass their own version. */
export type Context = {
  config: Config;
  pool: Pool;
  now: () => Date;
};

function createServer(ctx: Context) {
  return Fastify({
    logger: ctx.config.production ? { level: "info" } : false,
  }).withTypeProvider<TypeBoxTypeProvider>();
}

export type App = ReturnType<typeof createServer>;

export async function buildApp(ctx: Context): Promise<App> {
  const app = createServer(ctx);
  app.setErrorHandler(handleError);

  app.get("/api/health", async () => {
    await ctx.pool.query("SELECT 1");
    return { ok: true };
  });

  catalogRoutes(app, ctx);
  schedulingRoutes(app, ctx);

  return app;
}
