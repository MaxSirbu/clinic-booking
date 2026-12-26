import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, atReception, signedIn } from "../auth/guards.ts";
import { specialistIdOf } from "../catalog/queries.ts";
import { AppointmentView, Id, IdParams, Instant, LocalDate } from "../schemas.ts";
import { book, cancel, findAppointmentFor, listAgenda, recordOutcome } from "./appointments.ts";
import { findFreeStarts } from "./availability.ts";

export function schedulingRoutes(app: App, { config, pool, now }: Context) {
  app.get(
    "/api/availability",
    {
      schema: {
        tags: ["Booking"],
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
      onRequest: atReception,
      schema: {
        tags: ["Appointments"],
        summary: "Book for a patient who called or came in person",
        description: "No deposit is asked online: the patient can pay at the reception.",
        body: Type.Object({
          serviceId: Id,
          specialistId: Id,
          startsAt: Instant,
          patientId: Id,
        }),
        response: { 201: AppointmentView },
      },
    },
    async (request, reply) => {
      const { patientId, ...booking } = request.body;
      const appointment = await book(
        pool,
        { ...booking, patient: { id: patientId }, askDeposit: false },
        config,
        now(),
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

  app.get(
    "/api/agenda",
    {
      onRequest: allow(),
      schema: {
        tags: ["Appointments"],
        summary: "Appointments by day",
        description:
          "A specialist always gets their own agenda. The reception can pick any, or all.",
        querystring: Type.Object({
          from: LocalDate,
          days: Type.Integer({ minimum: 1, maximum: 31, default: 1 }),
          specialistId: Type.Optional(Id),
        }),
        response: { 200: Type.Array(AppointmentView) },
      },
    },
    async (request) => {
      const user = signedIn(request);
      const { from, days } = request.query;
      const specialistId =
        user.role === "specialist"
          ? await specialistIdOf(pool, user.id)
          : (request.query.specialistId ?? null);
      return listAgenda(pool, { from, days, specialistId, timeZone: config.timeZone });
    },
  );

  app.post(
    "/api/appointments/:id/cancel",
    {
      onRequest: allow(),
      schema: {
        tags: ["Appointments"],
        summary: "Cancel an appointment that has not started",
        params: IdParams,
        response: { 200: AppointmentView },
      },
    },
    async (request) => {
      const user = signedIn(request);
      const appointment = await findAppointmentFor(pool, user, request.params.id);
      return cancel(pool, appointment, user, config, now());
    },
  );

  app.post(
    "/api/appointments/:id/outcome",
    {
      onRequest: allow(),
      schema: {
        tags: ["Appointments"],
        summary: "Note whether the patient came",
        params: IdParams,
        body: Type.Object({
          outcome: Type.Union([Type.Literal("completed"), Type.Literal("no_show")]),
        }),
        response: { 200: AppointmentView },
      },
    },
    (request) =>
      recordOutcome(pool, signedIn(request), request.params.id, request.body.outcome, now()),
  );
}
