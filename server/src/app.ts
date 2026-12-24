import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import Fastify from "fastify";
import type { Config } from "./config.ts";
import { handleError } from "./errors.ts";

/** Everything a route needs. Tests pass their own version. */
export type Context = {
  config: Config;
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

  app.get("/api/health", async () => ({ ok: true }));

  return app;
}
