import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import type { App } from "./app.ts";
import { SESSION_COOKIE } from "./auth/guards.ts";

/** Builds the documentation from the same schemas that check the requests. */
export async function documentApi(app: App) {
  await app.register(swagger, {
    openapi: {
      info: {
        title: "Clinic booking API",
        version: "1.0.0",
        description: "Sign in with POST /api/auth/login first; the browser keeps the cookie.",
      },
      tags: [
        { name: "Catalog", description: "What can be booked, and with whom" },
        { name: "Appointments", description: "Free times, booking, cancelling, agendas" },
        { name: "Account", description: "Registration and sign-in" },
        { name: "Administration", description: "For the reception only" },
      ],
      components: {
        securitySchemes: { session: { type: "apiKey", in: "cookie", name: SESSION_COOKIE } },
      },
      security: [{ session: [] }],
    },
  });
  await app.register(swaggerUi, { routePrefix: "/api/docs", staticCSP: true });
}
