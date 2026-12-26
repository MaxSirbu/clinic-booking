import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, atReception, signedIn } from "../auth/guards.ts";
import { specialistIdOf } from "../catalog/queries.ts";
import {
  AppointmentChange,
  AppointmentView,
  FreeTimes,
  Id,
  IdParams,
  Instant,
  LocalDate,
} from "../schemas.ts";
import { book, cancel, findAppointmentFor, listAgenda, recordOutcome } from "./appointments.ts";
import { findFreeTimes } from "./availability.ts";
import { listChanges } from "./history.ts";
import { findTimesToMove, move } from "./move.ts";
import { bookSeries } from "./series.ts";

/** A few days of the agenda, with one specialist or with anyone. */
export const TimeSearch = Type.Object({
  specialistId: Type.Optional(Id),
  from: LocalDate,
  days: Type.Integer({ minimum: 1, maximum: 14, default: 7 }),
});
export const MoveTarget = Type.Object({ specialistId: Id, startsAt: Instant });

export function schedulingRoutes(app: App, { config, pool, now }: Context) {
  app.get(
    "/api/availability",
    {
      schema: {
        tags: ["Booking"],
        summary: "Free start times for a service, with one specialist or with anyone",
        description: "The reception also sees times that are very soon, or up to a year ahead.",
        querystring: Type.Object({ serviceId: Id, ...TimeSearch.properties }),
        response: { 200: FreeTimes },
      },
    },
    async (request) => ({
      times: await findFreeTimes(
        pool,
        { ...request.query, specialistId: request.query.specialistId ?? null },
        { timeZone: config.timeZone, now: now(), atReception: request.user !== null },
      ),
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
        { ...booking, patient: { id: patientId }, askDeposit: false, by: signedIn(request) },
        config,
        now(),
      );
      return reply.code(201).send(appointment);
    },
  );

  app.post(
    "/api/appointments/series",
    {
      onRequest: atReception,
      schema: {
        tags: ["Appointments"],
        summary: "Book a treatment that repeats every week or every few weeks",
        description: "Dates when the specialist or the patient is busy are skipped and reported.",
        body: Type.Object({
          serviceId: Id,
          specialistId: Id,
          startsAt: Instant,
          patientId: Id,
          everyWeeks: Type.Integer({ minimum: 1, maximum: 8 }),
          times: Type.Integer({ minimum: 2, maximum: 30 }),
        }),
        response: {
          201: Type.Object({
            booked: Type.Array(AppointmentView),
            skipped: Type.Array(Instant),
          }),
        },
      },
    },
    async (request, reply) =>
      reply.code(201).send(await bookSeries(pool, request.body, signedIn(request), config, now())),
  );

  app.get(
    "/api/appointments/:id/changes",
    {
      onRequest: allow(),
      schema: {
        tags: ["Appointments"],
        summary: "What happened to an appointment, and who did it",
        params: IdParams,
        response: { 200: Type.Array(AppointmentChange) },
      },
    },
    async (request) => {
      const { id } = await findAppointmentFor(pool, signedIn(request), request.params.id);
      return listChanges(pool, id);
    },
  );

  app.get(
    "/api/appointments/:id/availability",
    {
      onRequest: allow(),
      schema: {
        tags: ["Appointments"],
        summary: "Times where an appointment could be moved",
        params: IdParams,
        querystring: TimeSearch,
        response: { 200: FreeTimes },
      },
    },
    async (request) => {
      const appointment = await findAppointmentFor(pool, signedIn(request), request.params.id);
      return {
        times: await findTimesToMove(pool, appointment, request.query, false, config, now()),
      };
    },
  );

  app.post(
    "/api/appointments/:id/move",
    {
      onRequest: allow(),
      schema: {
        tags: ["Appointments"],
        summary: "Move an appointment to another time or specialist",
        params: IdParams,
        body: MoveTarget,
        response: { 200: AppointmentView },
      },
    },
    async (request) => {
      const user = signedIn(request);
      const appointment = await findAppointmentFor(pool, user, request.params.id);
      return move(pool, appointment, request.body, user, config, now());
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
