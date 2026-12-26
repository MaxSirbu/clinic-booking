import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import { queueEmail } from "../email/outbox.ts";
import { askForReview } from "../email/templates.ts";
import { AppError } from "../errors.ts";
import { sensitive } from "../protection.ts";
import { appointmentsToReview, findAppointmentByKey } from "../scheduling/appointments.ts";
import { BookingView, ReviewInput, ReviewView } from "../schemas.ts";

export function reviewRoutes(app: App, { pool, now }: Context) {
  app.post(
    "/api/bookings/:key/review",
    {
      config: sensitive,
      schema: {
        tags: ["Booking"],
        summary: "Say how a visit was. A second answer replaces the first.",
        params: Type.Object({ key: Type.String({ format: "uuid" }) }),
        body: ReviewInput,
        response: { 200: BookingView },
      },
    },
    async (request) => {
      const { key } = request.params;
      const { rating, comment } = request.body;
      const appointment = await findAppointmentByKey(pool, key);
      if (appointment.status !== "completed") {
        throw new AppError(409, "not_completed", {
          en: "You can leave a review after the visit.",
          ro: "Puteți lăsa o recenzie după vizită.",
        });
      }
      await pool.query(
        `INSERT INTO reviews (appointment_id, rating, comment, created_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT (appointment_id) DO UPDATE
         SET rating = excluded.rating, comment = excluded.comment, created_at = excluded.created_at`,
        [appointment.id, rating, comment.trim(), now()],
      );
      return findAppointmentByKey(pool, key);
    },
  );

  app.get(
    "/api/admin/reviews",
    {
      onRequest: allow("admin"),
      schema: {
        tags: ["Administration"],
        summary: "The last 200 reviews",
        response: { 200: Type.Array(ReviewView) },
      },
    },
    async () => {
      const result = await pool.query<ReviewView>(
        `SELECT r.appointment_id AS "appointmentId", r.rating, r.comment,
                r.created_at AS "createdAt", u.full_name AS "specialistName",
                btrim(p.first_name || ' ' || p.last_name) AS "patientName"
         FROM reviews r
         JOIN appointments a ON a.id = r.appointment_id
         JOIN patients p ON p.id = a.patient_id
         JOIN specialists sp ON sp.id = a.specialist_id
         JOIN users u ON u.id = sp.user_id
         ORDER BY r.created_at DESC LIMIT 200`,
      );
      return result.rows;
    },
  );
}

/** An hour or more after a visit, asks once how it was. */
export async function queueReviewRequests({ pool, config, now }: Context) {
  for (const appointment of await appointmentsToReview(pool, now())) {
    const email = { ...askForReview(config, appointment), onceKey: `review:${appointment.id}` };
    await queueEmail(pool, { kind: "review", ...email }, now());
  }
}
