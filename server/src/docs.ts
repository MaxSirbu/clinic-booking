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
        description:
          "Patients need no account. For everything else, sign in with POST /api/auth/login " +
          "first; the browser keeps the cookie.",
      },
      tags: [
        { name: "Catalog", description: "What can be booked, and with whom" },
        { name: "Booking", description: "Free times and booking, for patients" },
        {
          name: "Appointments",
          description: "Agendas and appointments, for the people who work here",
        },
        { name: "Patients", description: "Cards, notes and earlier visits" },
        { name: "Money", description: "Accounts, packages and salaries" },
        { name: "Stock", description: "Products and what visits use up" },
        { name: "Reception", description: "What happens at the desk" },
        { name: "Account", description: "Sign-in" },
        { name: "Administration", description: "How the clinic is set up" },
      ],
      components: {
        securitySchemes: { session: { type: "apiKey", in: "cookie", name: SESSION_COOKIE } },
      },
      security: [{ session: [] }],
    },
  });
  await app.register(swaggerUi, { routePrefix: "/api/docs", staticCSP: true });
}
