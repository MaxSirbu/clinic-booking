import type { User } from "../auth/sessions.ts";
import type { Config } from "../config.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { queueEmail } from "../email/outbox.ts";
import { bookingCancelled, bookingConfirmed } from "../email/templates.ts";
import { AppError, isOverlap, notFound } from "../errors.ts";
import type { Language } from "../schemas.ts";
import { findFreeStarts } from "./availability.ts";
import { FREE_CANCELLATION, PAYMENT_TIME } from "./rules.ts";

export type AppointmentStatus =
  "awaiting_payment" | "confirmed" | "completed" | "no_show" | "cancelled" | "expired";

export type Appointment = {
  id: number;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  priceCents: number;
  depositCents: number;
  holdExpiresAt: string | null;
  paymentStatus: "pending" | "paid" | "refund_due" | "refunded" | null;
  serviceName: string;
  serviceNameEn: string;
  specialistId: number;
  specialistName: string;
  /** Where the patient comes. Empty when the clinic did not write it. */
  address: string;
  /** The account of the specialist. Used for access checks, never sent to the browser. */
  specialistUserId: number;
  patientId: number;
  patientName: string;
  patientEmail: string;
  patientPhone: string | null;
  /** The language of the patient's emails. Null means the clinic's. Not sent to the browser either. */
  patientLanguage: Language | null;
};

const SELECT_APPOINTMENTS = `
  SELECT a.id, a.status,
         a.starts_at     AS "startsAt",
         a.ends_at       AS "endsAt",
         a.price_cents   AS "priceCents",
         a.deposit_cents AS "depositCents",
         a.hold_expires_at AS "holdExpiresAt",
         pay.status      AS "paymentStatus",
         sv.name         AS "serviceName",
         sv.name_en      AS "serviceNameEn",
         sp.id           AS "specialistId",
         sp.user_id      AS "specialistUserId",
         su.full_name    AS "specialistName",
         sp.address,
         p.id            AS "patientId",
         p.full_name     AS "patientName",
         p.email         AS "patientEmail",
         p.phone         AS "patientPhone",
         p.language      AS "patientLanguage"
  FROM appointments a
  JOIN services sv    ON sv.id = a.service_id
  JOIN specialists sp ON sp.id = a.specialist_id
  JOIN users su       ON su.id = sp.user_id
  JOIN users p        ON p.id = a.patient_id
  LEFT JOIN payments pay ON pay.appointment_id = a.id
`;

export async function findAppointment(db: Db, id: number): Promise<Appointment | null> {
  const result = await db.query<Appointment>(`${SELECT_APPOINTMENTS} WHERE a.id = $1`, [id]);
  return result.rows[0] ?? null;
}

const slotTaken = () =>
  new AppError(409, "slot_taken", {
    en: "This time is no longer free. Choose another one.",
    ro: "Ora aleasă nu mai este liberă. Alegeți alta.",
  });

export type Booking = {
  patientId: number;
  serviceId: number;
  specialistId: number;
  startsAt: string;
  /** Hold the time until the deposit is paid, if the service has one. */
  askDeposit: boolean;
};

export async function book(
  pool: Pool,
  booking: Booking,
  config: Config,
  now: Date,
): Promise<Appointment> {
  const startsAt = new Date(booking.startsAt);

  return inTransaction(pool, async (db) => {
    // Bookings for the same specialist wait here for each other. Without this, two inserts
    // could each wait for the other one, and PostgreSQL would have to abort both.
    // The order (patient, then specialist) is the same everywhere, for the same reason.
    const patient = await db.query(
      "SELECT 1 FROM users WHERE id = $1 AND role = 'patient' FOR NO KEY UPDATE",
      [booking.patientId],
    );
    if (patient.rowCount === 0)
      throw notFound({ en: "This patient does not exist.", ro: "Pacientul nu există." });
    await db.query("SELECT 1 FROM specialists WHERE id = $1 FOR NO KEY UPDATE", [
      booking.specialistId,
    ]);

    const day = await db.query<{ date: string }>(
      "SELECT ($1::timestamptz AT TIME ZONE $2)::date::text AS date",
      [startsAt, config.timeZone],
    );
    const free = await findFreeStarts(
      db,
      { ...booking, from: day.rows[0]!.date, days: 1 },
      { timeZone: config.timeZone, now },
    );
    if (!free.includes(startsAt.toISOString())) throw slotTaken();

    const created = await db.query<{ id: number }>(
      `INSERT INTO appointments
         (patient_id, specialist_id, service_id, starts_at, ends_at,
          price_cents, deposit_cents, created_at, status, hold_expires_at)
       SELECT $1, $2, id, $4, $4::timestamptz + make_interval(mins => duration_minutes),
              price_cents, deposit_cents, $5,
              CASE WHEN held THEN 'awaiting_payment' ELSE 'confirmed' END::appointment_status,
              CASE WHEN held THEN $7::timestamptz END
       FROM services, LATERAL (SELECT $6::boolean AND deposit_cents > 0 AS held) AS deposit
       WHERE id = $3
       RETURNING id`,
      [
        booking.patientId,
        booking.specialistId,
        booking.serviceId,
        startsAt,
        now,
        booking.askDeposit,
        new Date(now.getTime() + PAYMENT_TIME),
      ],
    );
    const appointment = (await findAppointment(db, created.rows[0]!.id))!;
    if (appointment.status === "confirmed") {
      const email = bookingConfirmed(config, appointment);
      await queueEmail(db, { kind: "booking_confirmed", ...email }, now);
    }
    return appointment;
  }).catch((error) => {
    if (isOverlap(error, "specialist_is_free")) throw slotTaken();
    if (isOverlap(error, "patient_is_free")) {
      throw new AppError(409, "patient_busy", {
        en: "The patient already has an appointment at this time.",
        ro: "Pacientul are deja o programare la această oră.",
      });
    }
    throw error;
  });
}

/**
 * Finds an appointment this person may work with. For anyone else it "does not exist":
 * even the fact that somebody has an appointment is private.
 */
export async function findAppointmentFor(db: Db, user: User, id: number): Promise<Appointment> {
  const appointment = await findAppointment(db, id);
  const allowed =
    appointment &&
    (user.role === "admin" ||
      appointment.patientId === user.id ||
      appointment.specialistUserId === user.id);
  if (!allowed)
    throw notFound({ en: "This appointment does not exist.", ro: "Programarea nu există." });
  return appointment;
}

export async function listForPatient(db: Db, patientId: number): Promise<Appointment[]> {
  const result = await db.query<Appointment>(
    `${SELECT_APPOINTMENTS} WHERE a.patient_id = $1 ORDER BY a.starts_at DESC LIMIT 200`,
    [patientId],
  );
  return result.rows;
}

/** Appointments between two days (local dates, both included), for one specialist or for all. */
export async function listAgenda(
  db: Db,
  filter: { from: string; days: number; specialistId: number | null; timeZone: string },
): Promise<Appointment[]> {
  const result = await db.query<Appointment>(
    `${SELECT_APPOINTMENTS}
     WHERE a.starts_at >= $1::date::timestamp AT TIME ZONE $3
       AND a.starts_at < ($1::date + $2::int)::timestamp AT TIME ZONE $3
       AND ($4::int IS NULL OR a.specialist_id = $4)
     ORDER BY a.starts_at, su.full_name`,
    [filter.from, filter.days, filter.timeZone, filter.specialistId],
  );
  return result.rows;
}

export async function cancel(
  pool: Pool,
  user: User,
  id: number,
  config: Config,
  now: Date,
): Promise<Appointment> {
  return inTransaction(pool, async (db) => {
    const { patientId, startsAt } = await findAppointmentFor(db, user, id);
    // The conditions are part of the UPDATE, so two clicks at once cannot both succeed.
    const cancelled = await db.query(
      `UPDATE appointments
       SET status = 'cancelled', cancelled_at = $2, cancelled_by = $3, hold_expires_at = NULL
       WHERE id = $1 AND status IN ('awaiting_payment', 'confirmed') AND starts_at > $2`,
      [id, now, user.id],
    );
    if (cancelled.rowCount === 0) {
      throw new AppError(409, "cannot_cancel", {
        en: "This appointment can no longer be cancelled.",
        ro: "Programarea nu mai poate fi anulată.",
      });
    }

    const byPatient = user.id === patientId;
    const early = Date.parse(startsAt) - now.getTime() >= FREE_CANCELLATION;
    if (!byPatient || early) {
      await db.query(
        "UPDATE payments SET status = 'refund_due' WHERE appointment_id = $1 AND status = 'paid'",
        [id],
      );
    }
    const appointment = (await findAppointment(db, id))!;
    await queueEmail(
      db,
      { kind: "booking_cancelled", ...bookingCancelled(config, appointment, byPatient) },
      now,
    );
    return appointment;
  });
}

/** After the start time, the specialist or the reception notes whether the patient came. */
export async function recordOutcome(
  db: Db,
  user: User,
  id: number,
  outcome: "completed" | "no_show",
  now: Date,
): Promise<Appointment> {
  await findAppointmentFor(db, user, id);
  // Both outcomes can replace each other, in case someone pressed the wrong button.
  const updated = await db.query(
    `UPDATE appointments SET status = $2
     WHERE id = $1 AND status IN ('confirmed', 'completed', 'no_show') AND starts_at <= $3`,
    [id, outcome, now],
  );
  if (updated.rowCount === 0) {
    throw new AppError(409, "not_started", {
      en: "Attendance is noted after the start time.",
      ro: "Prezența se notează după ora de început.",
    });
  }
  return (await findAppointment(db, id))!;
}

/** Appointments that start within a day. Skips those booked so late that a reminder is noise. */
export async function appointmentsToRemind(db: Db, now: Date): Promise<Appointment[]> {
  const result = await db.query<Appointment>(
    `${SELECT_APPOINTMENTS}
     WHERE a.status = 'confirmed'
       AND a.starts_at > $1 AND a.starts_at <= $1::timestamptz + interval '24 hours'
       AND a.created_at < a.starts_at - interval '24 hours'
       AND NOT EXISTS (SELECT 1 FROM emails WHERE once_key = 'reminder:' || a.id)`,
    [now],
  );
  return result.rows;
}

export async function listRefundsDue(db: Db): Promise<Appointment[]> {
  const result = await db.query<Appointment>(
    `${SELECT_APPOINTMENTS} WHERE pay.status = 'refund_due' ORDER BY pay.paid_at`,
  );
  return result.rows;
}
