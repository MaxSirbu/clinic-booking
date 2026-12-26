import cookie from "@fastify/cookie";
import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import Fastify, { type FastifyLoggerOptions } from "fastify";
import { reportRoutes } from "./admin/reports.ts";
import { adminRoomRoutes } from "./admin/rooms.ts";
import { adminServiceRoutes } from "./admin/services.ts";
import { adminSpecialistRoutes } from "./admin/specialists.ts";
import { stockRoutes } from "./admin/stock.ts";
import { teamRoutes } from "./admin/team.ts";
import { adminTimeOffRoutes } from "./admin/time-off.ts";
import { identifyUsers } from "./auth/guards.ts";
import { authRoutes } from "./auth/routes.ts";
import { catalogRoutes } from "./catalog/routes.ts";
import type { Config } from "./config.ts";
import type { Pool } from "./db/pool.ts";
import { documentApi } from "./docs.ts";
import type { Mailer } from "./email/outbox.ts";
import { emailRoutes } from "./email/routes.ts";
import { handleError } from "./errors.ts";
import { identifyLanguage } from "./language.ts";
import { billRoutes, financeRoutes } from "./money/routes.ts";
import { reviewRoutes } from "./patients/reviews.ts";
import { patientRoutes } from "./patients/routes.ts";
import type { PaymentProvider } from "./payments/provider.ts";
import { paymentRoutes } from "./payments/routes.ts";
import { protect } from "./protection.ts";
import { bookingRoutes } from "./scheduling/booking-routes.ts";
import { calendarRoutes } from "./scheduling/calendar-routes.ts";
import { schedulingRoutes } from "./scheduling/routes.ts";
import { serveWebsite } from "./website.ts";

/** Everything a route needs. Tests pass their own version. */
export type Context = {
  config: Config;
  pool: Pool;
  /** Null when no mail server is configured. */
  mailer: Mailer | null;
  /** Null when deposits are not collected online. */
  payments: PaymentProvider | null;
  now: () => Date;
  /** Where the built website is. Tests use their own. */
  websiteFolder?: string;
};

const KEY = /[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;
const logger: FastifyLoggerOptions = {
  level: "info",
  serializers: {
    // The key of an appointment opens it, so it does not belong in the logs.
    req: ({ method, url, ip }) => ({ method, url: url.replace(KEY, "…"), ip }),
  },
};

function createServer(ctx: Context) {
  return Fastify({
    logger: ctx.config.production ? logger : false,
    // Behind the hosting provider's proxy, the visitor's address comes in a header.
    trustProxy: (_address: string, hop: number) => hop < ctx.config.trustedProxies,
  }).withTypeProvider<TypeBoxTypeProvider>();
}

export type App = ReturnType<typeof createServer>;

export async function buildApp(ctx: Context): Promise<App> {
  const app = createServer(ctx);
  app.setErrorHandler(handleError);
  identifyLanguage(app, ctx); // First, because everything after it can refuse a request.
  await protect(app, ctx);
  await app.register(cookie);
  identifyUsers(app, ctx);
  await documentApi(app);

  app.get("/api/health", { schema: { hide: true } }, async () => {
    await ctx.pool.query("SELECT 1");
    return { ok: true };
  });

  authRoutes(app, ctx);
  catalogRoutes(app, ctx);
  bookingRoutes(app, ctx);
  schedulingRoutes(app, ctx);
  calendarRoutes(app, ctx);
  paymentRoutes(app, ctx);
  billRoutes(app, ctx);
  financeRoutes(app, ctx);
  adminRoomRoutes(app, ctx);
  reviewRoutes(app, ctx);
  stockRoutes(app, ctx);
  reportRoutes(app, ctx);
  teamRoutes(app, ctx);
  adminServiceRoutes(app, ctx);
  adminSpecialistRoutes(app, ctx);
  adminTimeOffRoutes(app, ctx);
  patientRoutes(app, ctx);
  emailRoutes(app, ctx);
  await serveWebsite(app, ctx.websiteFolder);

  return app;
}
