import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, signedIn } from "../auth/guards.ts";
import { AppError } from "../errors.ts";
import { AppointmentView, Id, IdParams, Instant, LocalDate } from "../schemas.ts";
import { book, findAppointmentFor } from "./appointments.ts";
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

  app.post(
    "/api/appointments",
    {
      onRequest: allow("patient", "admin"),
      schema: {
        tags: ["Appointments"],
        summary: "Book an appointment",
        description: "Patients book for themselves. The reception (admin) also sends patientId.",
        body: Type.Object({
          serviceId: Id,
          specialistId: Id,
          startsAt: Instant,
          patientId: Type.Optional(Id),
        }),
        response: { 201: AppointmentView },
      },
    },
    async (request, reply) => {
      const user = signedIn(request);
      const patientId = user.role === "admin" ? request.body.patientId : user.id;
      if (patientId === undefined) {
        throw new AppError(400, "patient_missing", "Alegeți pacientul.");
      }
      const appointment = await book(
        pool,
        { ...request.body, patientId },
        { timeZone: config.timeZone, now: now() },
      );
      return reply.code(201).send(appointment);
    },
  );

  app.get(
    "/api/appointments/:id",
    {
      onRequest: allow(),
      schema: {
        tags: ["Appointments"],
        summary: "One appointment",
        params: IdParams,
        response: { 200: AppointmentView },
      },
    },
    (request) => findAppointmentFor(pool, signedIn(request), request.params.id),
  );
}
