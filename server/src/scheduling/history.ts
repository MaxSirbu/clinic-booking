import type { User } from "../auth/sessions.ts";
import type { Db } from "../db/pool.ts";
import type { AppointmentChange } from "../schemas.ts";

/** Who did something: a colleague, the patient, or nobody (a background job, a payment). */
export type Actor = User | "patient" | "system";

/** Writes down what happened to an appointment, in the same transaction as the change itself. */
export async function noteChange(
  db: Db,
  appointmentId: number,
  kind: Exclude<AppointmentChange["kind"], "moved">,
  by: Actor,
  now: Date,
) {
  await db.query(
    `INSERT INTO appointment_changes (appointment_id, kind, actor, user_id, created_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [appointmentId, kind, ...actorColumns(by), now],
  );
}

export const actorColumns = (by: Actor): [string, number | null] =>
  typeof by === "string" ? [by, null] : ["staff", by.id];

export async function listChanges(db: Db, appointmentId: number): Promise<AppointmentChange[]> {
  const result = await db.query<AppointmentChange>(
    `SELECT c.kind, c.actor, c.created_at AS "createdAt",
            u.full_name AS "userName",
            c.old_starts_at AS "oldStartsAt",
            su.full_name AS "oldSpecialistName"
     FROM appointment_changes c
     LEFT JOIN users u ON u.id = c.user_id
     LEFT JOIN specialists sp ON sp.id = c.old_specialist_id
     LEFT JOIN users su ON su.id = sp.user_id
     WHERE c.appointment_id = $1 ORDER BY c.id`,
    [appointmentId],
  );
  return result.rows;
}
