import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { FREE_CANCELLATION } from "../scheduling/rules.ts";
import { ServiceView, SpecialistView } from "../schemas.ts";
import { listServices, listSpecialists } from "./queries.ts";

export function catalogRoutes(app: App, { config, pool, payments }: Context) {
  app.get(
    "/api/clinic",
    {
      schema: {
        tags: ["Catalog"],
        summary: "Name, time zone and rules of the clinic",
        response: {
          200: Type.Object({
            name: Type.String(),
            timeZone: Type.String(),
            currency: Type.String(),
            depositsOnline: Type.Boolean(),
            freeCancellationHours: Type.Integer(),
          }),
        },
      },
    },
    async () => ({
      name: config.clinicName,
      timeZone: config.timeZone,
      currency: config.currency,
      depositsOnline: payments !== null,
      freeCancellationHours: FREE_CANCELLATION / (60 * 60_000),
    }),
  );

  app.get(
    "/api/services",
    {
      schema: {
        tags: ["Catalog"],
        summary: "Services that can be booked",
        response: { 200: Type.Array(ServiceView) },
      },
    },
    () => listServices(pool, { includeInactive: false }),
  );

  app.get(
    "/api/specialists",
    {
      schema: {
        tags: ["Catalog"],
        summary: "Specialists and the services each one offers",
        response: { 200: Type.Array(SpecialistView) },
      },
    },
    () => listSpecialists(pool, { includeInactive: false }),
  );
}
