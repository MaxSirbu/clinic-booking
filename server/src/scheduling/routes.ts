import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { Id, Instant, LocalDate } from "../schemas.ts";
import { findFreeStarts } from "./availability.ts";

export function schedulingRoutes(app: App, { config, pool, now }: Context) {
  app.get(
    "/api/availability",
    {
      schema: {
        tags: ["Appointments"],
        summary: "Free start times for a service with a specialist",
        querystring: Type.Object({
          serviceId: Id,
          specialistId: Id,
          from: LocalDate,
          days: Type.Integer({ minimum: 1, maximum: 14, default: 7 }),
        }),
        response: { 200: Type.Object({ starts: Type.Array(Instant) }) },
      },
    },
    async (request) => ({
      starts: await findFreeStarts(pool, request.query, {
        timeZone: config.timeZone,
        now: now(),
      }),
    }),
  );
}
