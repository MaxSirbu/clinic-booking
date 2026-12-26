import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import type { App, Context } from "./app.ts";
import { AppError } from "./errors.ts";

/** Stricter limit for routes where someone could guess passwords or flood a mailbox. */
export const sensitive = { rateLimit: { max: 10, timeWindow: "1 minute" } };

const READ_ONLY = new Set(["GET", "HEAD", "OPTIONS"]);

export async function protect(app: App, { config }: Context) {
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        // Only meaningful over HTTPS; on a local http:// address it would break the page.
        upgradeInsecureRequests: config.appUrl.startsWith("https:") ? [] : null,
      },
    },
  });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: "1 minute",
    errorResponseBuilder: () =>
      new AppError(429, "too_many_requests", {
        en: "Too many tries. Come back in a minute.",
        ro: "Prea multe încercări. Reveniți peste un minut.",
      }),
  });

  // Browsers say which site a request comes from. A page on another site must not be able
  // to change anything here with the visitor's cookie (CSRF).
  app.addHook("onRequest", async (request) => {
    const { origin } = request.headers;
    if (READ_ONLY.has(request.method) || !origin) return;
    if (!URL.canParse(origin) || new URL(origin).host !== request.host) {
      throw new AppError(403, "foreign_origin", {
        en: "The request comes from another website.",
        ro: "Cererea vine de pe alt site.",
      });
    }
  });
}
