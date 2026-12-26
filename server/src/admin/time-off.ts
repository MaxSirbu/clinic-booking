import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import { inTransaction } from "../db/pool.ts";
import { AppError, notFound } from "../errors.ts";
import { Id, IdParams, LocalDate, TimeOffView } from "../schemas.ts";

export function adminTimeOffRoutes(app: App, { config, pool, now }: Context) {
  const onRequest = allow("admin");
  const tags = ["Administration"];

  app.get(
    "/api/admin/specialists/:id/time-off",
    {
      onRequest,
      schema: {
        tags,
        summary: "Current and future time off",
        params: IdParams,
        response: { 200: Type.Array(TimeOffView) },
      },
    },
    async (request) => {
      // Stored as moments; the end is midnight after the last day, so step back to that day.
      const result = await pool.query<TimeOffView>(
        `SELECT id, reason,
                (starts_at AT TIME ZONE $2)::date::text AS "from",
                ((ends_at AT TIME ZONE $2)::date - 1)::text AS "to"
         FROM time_off WHERE specialist_id = $1 AND ends_at > $3 ORDER BY starts_at`,
        [request.params.id, config.timeZone, now()],
      );
      return result.rows;
    },
  );

  app.post(
    "/api/admin/specialists/:id/time-off",
    {
      onRequest,
      schema: {
        tags,
        summary: "Add time off, in whole days",
        params: IdParams,
        body: Type.Object({
          from: LocalDate,
          to: LocalDate,
          reason: Type.String({ maxLength: 200 }),
        }),
        response: { 201: Type.Object({ id: Id }) },
      },
    },
    async (request, reply) => {
      const { from, to, reason } = request.body;
      if (to < from) {
        throw new AppError(400, "bad_period", {
          en: "The last day must be after the first.",
          ro: "Ultima zi trebuie să fie după prima.",
        });
      }
      const created = await inTransaction(pool, async (db) => {
        // The same lock as when booking: nobody can book into the days being closed.
        const found = await db.query("SELECT 1 FROM specialists WHERE id = $1 FOR NO KEY UPDATE", [
          request.params.id,
        ]);
        if (found.rowCount === 0)
          throw notFound({ en: "This specialist does not exist.", ro: "Specialistul nu există." });

        const inserted = await db.query<{ id: number; booked: number }>(
          `INSERT INTO time_off (specialist_id, starts_at, ends_at, reason)
           VALUES ($1, $2::date::timestamp AT TIME ZONE $4,
                   ($3::date + 1)::timestamp AT TIME ZONE $4, $5)
           RETURNING id,
             (SELECT count(*)::int FROM appointments a
              WHERE a.specialist_id = $1
                AND a.status IN ('awaiting_payment', 'confirmed')
                AND tstzrange(a.starts_at, a.ends_at) && tstzrange(
                      $2::date::timestamp AT TIME ZONE $4,
                      ($3::date + 1)::timestamp AT TIME ZONE $4)) AS booked`,
          [request.params.id, from, to, config.timeZone, reason.trim()],
        );
        const { id, booked } = inserted.rows[0]!;
        if (booked > 0) {
          throw new AppError(409, "has_appointments", {
            en: `There are appointments in this period (${booked}). Cancel them first.`,
            ro: `Există programări în această perioadă (${booked}). Anulați-le întâi.`,
          });
        }
        return { id };
      });
      return reply.code(201).send(created);
    },
  );

  app.delete(
    "/api/admin/time-off/:id",
    {
      onRequest,
      schema: {
        tags,
        summary: "Remove time off",
        params: IdParams,
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      const deleted = await pool.query("DELETE FROM time_off WHERE id = $1", [request.params.id]);
      if (deleted.rowCount === 0)
        throw notFound({ en: "This period does not exist.", ro: "Perioada nu există." });
      return reply.code(204).send(null);
    },
  );
}
