import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, signedIn } from "../auth/guards.ts";
import { specialistIdOf } from "../catalog/queries.ts";
import { AppError } from "../errors.ts";
import { AppointmentView, Id, IdParams, Instant, LocalDate } from "../schemas.ts";
import {
  book,
  cancel,
  findAppointmentFor,
  listAgenda,
  listForPatient,
  recordOutcome,
} from "./appointments.ts";
import { findFreeStarts } from "./availability.ts";

export function schedulingRoutes(app: App, { config, pool, payments, now }: Context) {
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
        throw new AppError(400, "patient_missing", {
          en: "Choose the patient.",
          ro: "Alegeți pacientul.",
        });
      }
      const appointment = await book(
        pool, // At the reception the deposit is paid in person.
        { ...request.body, patientId, askDeposit: payments !== null && user.role === "patient" },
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
    "/api/my-appointments",
    {
      onRequest: allow("patient"),
      schema: {
        tags: ["Appointments"],
        summary: "The signed-in patient's appointments, newest first",
        response: { 200: Type.Array(AppointmentView) },
      },
    },
    (request) => listForPatient(pool, signedIn(request).id),
  );

  app.get(
    "/api/agenda",
    {
      onRequest: allow("specialist", "admin"),
      schema: {
        tags: ["Appointments"],
        summary: "Appointments by day",
        description: "A specialist always gets their own agenda. The admin can pick any, or all.",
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
        user.role === "admin"
          ? (request.query.specialistId ?? null)
          : await specialistIdOf(pool, user.id);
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
    (request) => cancel(pool, signedIn(request), request.params.id, config, now()),
  );

  app.post(
    "/api/appointments/:id/outcome",
    {
      onRequest: allow("specialist", "admin"),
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
