import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, signedIn } from "../auth/guards.ts";
import { notFound } from "../errors.ts";
import { listRefundsDue } from "../scheduling/appointments.ts";
import { AppointmentView, IdParams } from "../schemas.ts";
import { markRefunded, recordPayment, startPayment } from "./payments.ts";

export function paymentRoutes(app: App, ctx: Context) {
  const { pool, payments } = ctx;

  app.post(
    "/api/appointments/:id/pay",
    {
      onRequest: allow("patient"),
      schema: {
        tags: ["Appointments"],
        summary: "Get the page where the deposit is paid",
        params: IdParams,
        response: { 200: Type.Object({ url: Type.String() }) },
      },
    },
    async (request) => ({ url: await startPayment(ctx, signedIn(request), request.params.id) }),
  );

  app.get(
    "/api/admin/refunds",
    {
      onRequest: allow("admin"),
      schema: {
        tags: ["Administration"],
        summary: "Cancelled appointments whose deposit must be returned",
        response: { 200: Type.Array(AppointmentView) },
      },
    },
    () => listRefundsDue(pool),
  );

  app.post(
    "/api/admin/refunds/:id",
    {
      onRequest: allow("admin"),
      schema: {
        tags: ["Administration"],
        summary: "Note that a deposit was returned",
        description: "The id is the appointment's. The money itself is returned at the provider.",
        params: IdParams,
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await markRefunded(pool, request.params.id);
      return reply.code(204).send(null);
    },
  );

  if (payments?.demo) {
    app.post(
      "/api/demo-payments/:sessionId",
      {
        onRequest: allow("patient"),
        schema: {
          tags: ["Appointments"],
          summary: "Pretend to pay (only when PAYMENTS=demo)",
          params: Type.Object({ sessionId: Type.String({ maxLength: 100 }) }),
          response: { 200: Type.Object({ appointmentId: Type.Integer() }) },
        },
      },
      async (request) => {
        const found = await pool.query<{ appointmentId: number }>(
          `SELECT a.id AS "appointmentId" FROM payments p
           JOIN appointments a ON a.id = p.appointment_id
           WHERE p.session_id = $1 AND a.patient_id = $2`,
          [request.params.sessionId, signedIn(request).id],
        );
        const payment = found.rows[0];
        if (!payment)
          throw notFound({ en: "This payment does not exist.", ro: "Plata nu există." });
        await recordPayment(ctx, request.params.sessionId);
        return payment;
      },
    );
  }

  if (payments && !payments.demo) {
    app.register(async (scope) => {
      // The signature covers the exact bytes Stripe sent, so this route needs them unparsed.
      scope.addContentTypeParser(
        "application/json",
        { parseAs: "buffer" },
        (_request, body, done) => done(null, body),
      );
      scope.post(
        "/api/webhooks/stripe",
        { config: { rateLimit: false }, schema: { hide: true } },
        async (request) => {
          const signature = String(request.headers["stripe-signature"] ?? "");
          const sessionId = payments.readPaidSession(request.body as Buffer, signature);
          if (sessionId) await recordPayment(ctx, sessionId);
          return { received: true };
        },
      );
    });
  }
}
