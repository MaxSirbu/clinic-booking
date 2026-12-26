import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { queueEmail } from "../email/outbox.ts";
import { yourBookings } from "../email/templates.ts";
import { startPayment } from "../payments/payments.ts";
import { sensitive } from "../protection.ts";
import {
  BookingView,
  Email,
  FreeTimes,
  Id,
  Instant,
  LocalDate,
  PatientDetails,
} from "../schemas.ts";
import { book, cancel, findAppointmentByKey, listUpcoming } from "./appointments.ts";
import { writeCalendar } from "./calendar.ts";
import { findTimesToMove, move } from "./move.ts";
import { MoveTarget, TimeSearch } from "./routes.ts";
import { joinWaitingList } from "./waiting-list.ts";

const KeyParams = Type.Object({ key: Type.String({ format: "uuid" }) });
const tags = ["Booking"];

/** What a patient can do. Nobody signs in here: the key in the address is the proof. */
export function bookingRoutes(app: App, ctx: Context) {
  const { config, pool, payments, now } = ctx;

  app.post(
    "/api/bookings",
    {
      config: sensitive,
      schema: {
        tags,
        summary: "Book an appointment, without an account",
        body: Type.Object({
          serviceId: Id,
          specialistId: Id,
          startsAt: Instant,
          patient: PatientDetails,
          note: Type.Optional(Type.String({ maxLength: 500 })),
          consent: Type.Literal(true, { description: "Agrees that the clinic keeps the details" }),
        }),
        response: { 201: BookingView },
      },
    },
    async (request, reply) => {
      const { patient, ...booking } = request.body;
      const appointment = await book(
        pool,
        {
          ...booking,
          patient: { ...patient, language: request.language },
          askDeposit: payments !== null,
          by: "patient",
        },
        config,
        now(),
      );
      return reply.code(201).send(appointment);
    },
  );

  app.post(
    "/api/bookings/find",
    {
      config: sensitive,
      schema: {
        tags,
        summary: "Email the links of the upcoming appointments",
        description: "Answers the same whether or not there are any.",
        body: Type.Object({ email: Email }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      const upcoming = await listUpcoming(pool, request.body.email, now());
      if (upcoming.length > 0) {
        const email = yourBookings(config, upcoming, request.language);
        await queueEmail(pool, { kind: "find_bookings", ...email }, now());
      }
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/api/bookings/:key",
    {
      schema: {
        tags,
        summary: "The appointment behind a link",
        params: KeyParams,
        response: { 200: BookingView },
      },
    },
    (request) => findAppointmentByKey(pool, request.params.key),
  );

  app.get(
    "/api/bookings/:key/calendar.ics",
    {
      schema: {
        tags,
        summary: "The appointment as a file for the patient's calendar",
        params: KeyParams,
        response: { 200: Type.String() },
      },
    },
    async (request, reply) => {
      const a = await findAppointmentByKey(pool, request.params.key);
      const event = {
        ...a,
        uid: `${a.key}@clinic-booking`,
        title: `${config.clinicName}, ${a.specialistName}`,
        url: `${config.appUrl}/appointment/${a.key}`,
      };
      return reply
        .type("text/calendar; charset=utf-8")
        .header("content-disposition", 'attachment; filename="appointment.ics"')
        .send(writeCalendar(config.clinicName, [event], now()));
    },
  );

  app.get(
    "/api/bookings/:key/availability",
    {
      schema: {
        tags,
        summary: "Times where the appointment could be moved",
        params: KeyParams,
        querystring: TimeSearch,
        response: { 200: FreeTimes },
      },
    },
    async (request) => {
      const appointment = await findAppointmentByKey(pool, request.params.key);
      return {
        times: await findTimesToMove(pool, appointment, request.query, true, config, now()),
      };
    },
  );

  app.post(
    "/api/bookings/:key/move",
    {
      schema: {
        tags,
        summary: "Move an appointment, at least 24 hours before it starts",
        params: KeyParams,
        body: MoveTarget,
        response: { 200: BookingView },
      },
    },
    async (request) => {
      const appointment = await findAppointmentByKey(pool, request.params.key);
      return move(pool, appointment, request.body, null, config, now());
    },
  );

  app.post(
    "/api/waiting-list",
    {
      config: sensitive,
      schema: {
        tags,
        summary: "Ask for an email when a time becomes free",
        body: Type.Object({
          serviceId: Id,
          specialistId: Type.Union([Id, Type.Null()], { description: "Null for anyone" }),
          from: LocalDate,
          to: LocalDate,
          patient: PatientDetails,
          consent: Type.Literal(true),
        }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      const { patient, ...wish } = request.body;
      const language = request.language;
      await joinWaitingList(pool, { ...wish, patient: { ...patient, language } }, now());
      return reply.code(204).send(null);
    },
  );

  app.post(
    "/api/bookings/:key/cancel",
    {
      schema: {
        tags,
        summary: "Cancel an appointment that has not started",
        params: KeyParams,
        response: { 200: BookingView },
      },
    },
    async (request) => {
      const appointment = await findAppointmentByKey(pool, request.params.key);
      return cancel(pool, appointment, null, config, now());
    },
  );

  app.post(
    "/api/bookings/:key/pay",
    {
      schema: {
        tags,
        summary: "Get the page where the deposit is paid",
        params: KeyParams,
        response: { 200: Type.Object({ url: Type.String() }) },
      },
    },
    async (request) => {
      const appointment = await findAppointmentByKey(pool, request.params.key);
      return { url: await startPayment(ctx, appointment) };
    },
  );
}
