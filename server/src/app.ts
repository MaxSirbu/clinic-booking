import cookie from "@fastify/cookie";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import Fastify from "fastify";
import { identifyUsers } from "./auth/guards.ts";
import { authRoutes } from "./auth/routes.ts";
import { catalogRoutes } from "./catalog/routes.ts";
import type { Config } from "./config.ts";
import type { Pool } from "./db/pool.ts";
import { handleError } from "./errors.ts";
import { protect } from "./protection.ts";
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
    // Behind the hosting provider's proxy, the visitor's address comes in a header.
    trustProxy: ctx.config.production && ((_address: string, hop: number) => hop === 0),
  }).withTypeProvider<TypeBoxTypeProvider>();
}

export type App = ReturnType<typeof createServer>;

export async function buildApp(ctx: Context): Promise<App> {
  const app = createServer(ctx);
  app.setErrorHandler(handleError);
  await protect(app, ctx);
  await app.register(cookie);
  identifyUsers(app, ctx);

  app.get("/api/health", async () => {
    await ctx.pool.query("SELECT 1");
    return { ok: true };
  });

  authRoutes(app, ctx);
  catalogRoutes(app, ctx);
  schedulingRoutes(app, ctx);

  return app;
}
