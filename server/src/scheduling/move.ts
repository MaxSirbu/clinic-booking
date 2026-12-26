import type { User } from "../auth/sessions.ts";
import type { Config } from "../config.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { queueEmail } from "../email/outbox.ts";
import { bookingMoved } from "../email/templates.ts";
import { AppError } from "../errors.ts";
import {
  type Appointment,
  explainOverlap,
  findAppointment,
  localDate,
  slotTaken,
} from "./appointments.ts";
import { findFreeStarts, findFreeTimes, pickRoom } from "./availability.ts";
import { actorColumns } from "./history.ts";
import { FREE_CANCELLATION } from "./rules.ts";

const minutesBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000;

/** What the search for free times has to know about the appointment that is being moved. */
const moving = (a: Appointment) => ({
  id: a.id,
  minutes: minutesBetween(a.startsAt, a.endsAt),
  breakMinutes: minutesBetween(a.endsAt, a.busyUntil),
});

/** Times where an appointment could go. */
export function findTimesToMove(
  db: Db,
  appointment: Appointment,
  search: { from: string; days: number; specialistId?: number },
  byPatient: boolean,
  config: Config,
  now: Date,
) {
  return findFreeTimes(
    db,
    {
      serviceId: appointment.serviceId,
      specialistId: search.specialistId ?? null,
      from: search.from,
      days: search.days,
      moving: moving(appointment),
    },
    { timeZone: config.timeZone, now, atReception: !byPatient },
  );
}

/** Moves for a colleague, or for the patient when there is no user. The price stays the same. */
export async function move(
  pool: Pool,
  before: Appointment,
  target: { startsAt: string; specialistId: number },
  user: User | null,
  config: Config,
  now: Date,
): Promise<Appointment> {
  const startsAt = new Date(target.startsAt);
  const { id } = before;

  return inTransaction(pool, async (db) => {
    // The same order as when booking: the patient, the specialists, the rooms.
    await db.query("SELECT 1 FROM patients WHERE id = $1 FOR NO KEY UPDATE", [before.patientId]);
    await db.query(
      "SELECT 1 FROM specialists WHERE id = ANY ($1::int[]) ORDER BY id FOR NO KEY UPDATE",
      [[before.specialistId, target.specialistId]],
    );
    await db.query("SELECT 1 FROM appointments WHERE id = $1 FOR UPDATE", [id]);
    const current = (await findAppointment(db, id))!;
    refuseLateMove(current, user === null, now);
    const same =
      current.specialistId === target.specialistId &&
      Date.parse(current.startsAt) === startsAt.getTime();
    if (same) return current;

    const free = await findFreeStarts(
      db,
      {
        serviceId: current.serviceId,
        specialistId: target.specialistId,
        from: await localDate(db, startsAt, config.timeZone),
        days: 1,
        moving: moving(current),
      },
      { timeZone: config.timeZone, now, atReception: user !== null },
    );
    if (!free.includes(startsAt.toISOString())) throw slotTaken();

    const shift = startsAt.getTime() - Date.parse(current.startsAt);
    const endsAt = new Date(Date.parse(current.endsAt) + shift);
    const busyUntil = new Date(Date.parse(current.busyUntil) + shift);
    const room = await pickRoom(db, current.serviceId, { start: startsAt, end: busyUntil }, id);
    if (room === "all taken") throw slotTaken();

    await db.query(
      `UPDATE appointments
       SET starts_at = $2, ends_at = $3, busy_until = $4, specialist_id = $5, room_id = $6
       WHERE id = $1`,
      [
        id,
        startsAt,
        endsAt,
        busyUntil,
        target.specialistId,
        room === "none needed" ? null : room.id,
      ],
    );
    await db.query(
      `INSERT INTO appointment_changes
         (appointment_id, kind, actor, user_id, old_starts_at, old_specialist_id, created_at)
       VALUES ($1, 'moved', $2, $3, $4, $5, $6)`,
      [id, ...actorColumns(user ?? "patient"), current.startsAt, current.specialistId, now],
    );
    await forgetReminder(db, id);

    const moved = (await findAppointment(db, id))!;
    await queueEmail(
      db,
      { kind: "booking_moved", ...bookingMoved(config, moved, current.startsAt) },
      now,
    );
    return moved;
  }).catch((error) => {
    throw explainOverlap(error, user === null);
  });
}

function refuseLateMove(a: Appointment, byPatient: boolean, now: Date) {
  const notice = Date.parse(a.startsAt) - now.getTime();
  const active = a.status === "confirmed" || a.status === "awaiting_payment";
  if (!active || notice <= 0) {
    throw new AppError(409, "cannot_move", {
      en: "This appointment can no longer be moved.",
      ro: "Programarea nu mai poate fi mutată.",
    });
  }
  if (byPatient && notice < FREE_CANCELLATION) {
    throw new AppError(409, "too_late_to_move", {
      en: "There are less than 24 hours left. Call us to move the appointment.",
      ro: "Au rămas mai puțin de 24 de ore. Sunați-ne ca să mutăm programarea.",
    });
  }
}

/** The new time gets its own reminder, and the old one must not go out any more. */
async function forgetReminder(db: Db, id: number) {
  const key = `reminder:${id}`;
  await db.query("DELETE FROM emails WHERE once_key = $1 AND status = 'pending'", [key]);
  await db.query("UPDATE emails SET once_key = NULL WHERE once_key = $1", [key]);
}
