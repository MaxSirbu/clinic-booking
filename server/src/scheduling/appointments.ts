import { countProducts } from "../admin/stock.ts";
import type { User } from "../auth/sessions.ts";
import type { Config } from "../config.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { queueEmail } from "../email/outbox.ts";
import { bookingCancelled, bookingConfirmed } from "../email/templates.ts";
import { AppError, isOverlap, notFound } from "../errors.ts";
import { findOrAddPatient } from "../patients/patients.ts";
import type { Language, PatientDetails } from "../schemas.ts";
import { findFreeStarts, pickRoom } from "./availability.ts";
import { type Actor, noteChange } from "./history.ts";
import { FREE_CANCELLATION, MAX_UPCOMING, PAYMENT_TIME } from "./rules.ts";

export type AppointmentStatus =
  "awaiting_payment" | "confirmed" | "completed" | "no_show" | "cancelled" | "expired";

export type Appointment = {
  id: number;
  /** The secret of the patient's link. */
  key: string;
  source: "online" | "reception";
  startsAt: string;
  endsAt: string;
  /** The end of the break after it. */
  busyUntil: string;
  status: AppointmentStatus;
  priceCents: number;
  discountCents: number;
  depositCents: number;
  holdExpiresAt: string | null;
  paymentStatus: "pending" | "paid" | "refund_due" | "refunded" | null;
  serviceId: number;
  serviceName: string;
  serviceNameEn: string;
  specialistId: number;
  specialistName: string;
  /** Where the patient comes. Empty when the clinic did not write it. */
  address: string;
  roomName: string | null;
  /** The account of the specialist. Used for access checks, never sent to the browser. */
  specialistUserId: number;
  patientId: number;
  patientName: string;
  patientEmail: string | null;
  patientPhone: string | null;
  patientNote: string;
  recommendations: string;
  review: { rating: number; comment: string } | null;
  /** The language of the patient's emails. Null means the clinic's. Not sent to the browser either. */
  patientLanguage: Language | null;
};

const SELECT_APPOINTMENTS = `
  SELECT a.id, a.key, a.status, a.source,
         a.starts_at     AS "startsAt",
         a.ends_at       AS "endsAt",
         a.busy_until    AS "busyUntil",
         a.price_cents   AS "priceCents",
         a.discount_cents AS "discountCents",
         a.deposit_cents AS "depositCents",
         a.hold_expires_at AS "holdExpiresAt",
         a.patient_note  AS "patientNote",
         a.recommendations,
         CASE WHEN rv.rating IS NOT NULL
              THEN json_build_object('rating', rv.rating, 'comment', rv.comment) END AS review,
         pay.status      AS "paymentStatus",
         sv.id           AS "serviceId",
         sv.name         AS "serviceName",
         sv.name_en      AS "serviceNameEn",
         sp.id           AS "specialistId",
         sp.user_id      AS "specialistUserId",
         su.full_name    AS "specialistName",
         sp.address,
         r.name          AS "roomName",
         p.id            AS "patientId",
         btrim(p.first_name || ' ' || p.last_name) AS "patientName",
         p.email         AS "patientEmail",
         p.phone         AS "patientPhone",
         p.language      AS "patientLanguage"
  FROM appointments a
  JOIN services sv    ON sv.id = a.service_id
  JOIN specialists sp ON sp.id = a.specialist_id
  JOIN users su       ON su.id = sp.user_id
  JOIN patients p     ON p.id = a.patient_id
  LEFT JOIN reviews rv ON rv.appointment_id = a.id
  LEFT JOIN rooms r ON r.id = a.room_id
  LEFT JOIN payments pay ON pay.appointment_id = a.id
`;

export async function findAppointment(db: Db, id: number): Promise<Appointment | null> {
  const result = await db.query<Appointment>(`${SELECT_APPOINTMENTS} WHERE a.id = $1`, [id]);
  return result.rows[0] ?? null;
}

/** The day of a moment on the clinic's calendar, as YYYY-MM-DD. */
export async function localDate(db: Db, moment: Date, timeZone: string): Promise<string> {
  const day = await db.query<{ date: string }>(
    "SELECT ($1::timestamptz AT TIME ZONE $2)::date::text AS date",
    [moment, timeZone],
  );
  return day.rows[0]!.date;
}

export const slotTaken = () =>
  new AppError(409, "slot_taken", {
    en: "This time is no longer free. Choose another one.",
    ro: "Ora aleasă nu mai este liberă. Alegeți alta.",
  });

export type Booking = {
  /** The reception picks a record. A visitor writes their details, and has no other right. */
  patient: { id: number } | (PatientDetails & { language: Language });
  serviceId: number;
  specialistId: number;
  startsAt: string;
  note?: string;
  /** Hold the time until the deposit is paid, if the service has one. */
  askDeposit: boolean;
  by: Actor;
  /** No email about this one, because another one will cover it. */
  quiet?: boolean;
};

export async function book(
  pool: Pool,
  booking: Booking,
  config: Config,
  now: Date,
): Promise<Appointment> {
  const startsAt = new Date(booking.startsAt);
  const { patient } = booking;
  const visitor = "id" in patient ? null : patient;

  return inTransaction(pool, async (db) => {
    // Bookings for the same specialist wait here for each other. Without this, two inserts
    // could each wait for the other one, and PostgreSQL would have to abort both.
    // The order (patient, then specialist) is the same everywhere, for the same reason.
    const patientId =
      "id" in patient ? patient.id : await findOrAddPatient(db, patient, patient.language, now);
    const found = await db.query(
      "SELECT 1 FROM patients WHERE id = $1 AND erased_at IS NULL FOR NO KEY UPDATE",
      [patientId],
    );
    if (found.rowCount === 0)
      throw notFound({ en: "This patient does not exist.", ro: "Pacientul nu există." });
    if (visitor) await refuseTooMany(db, visitor.email, now);
    await db.query("SELECT 1 FROM specialists WHERE id = $1 FOR NO KEY UPDATE", [
      booking.specialistId,
    ]);

    const { serviceId, specialistId } = booking;
    const free = await findFreeStarts(
      db,
      { serviceId, specialistId, from: await localDate(db, startsAt, config.timeZone), days: 1 },
      { timeZone: config.timeZone, now, atReception: !visitor },
    );
    if (!free.includes(startsAt.toISOString())) throw slotTaken();
    const busyUntil = await endOfBreak(db, serviceId, startsAt);
    const room = await pickRoom(db, serviceId, { start: startsAt, end: busyUntil });
    if (room === "all taken") throw slotTaken();

    const created = await db.query<{ id: number }>(
      `INSERT INTO appointments
         (patient_id, specialist_id, service_id, starts_at, ends_at,
          price_cents, deposit_cents, created_at, source, patient_note, busy_until, room_id,
          status, hold_expires_at)
       SELECT $1, $2, id, $4, $4::timestamptz + make_interval(mins => duration_minutes),
              price_cents, deposit_cents, $5, $8, $9, $10, $11,
              CASE WHEN held THEN 'awaiting_payment' ELSE 'confirmed' END::appointment_status,
              CASE WHEN held THEN $7::timestamptz END
       FROM services, LATERAL (SELECT $6::boolean AND deposit_cents > 0 AS held) AS deposit
       WHERE id = $3
       RETURNING id`,
      [
        patientId,
        booking.specialistId,
        booking.serviceId,
        startsAt,
        now,
        booking.askDeposit,
        new Date(now.getTime() + PAYMENT_TIME),
        visitor ? "online" : "reception",
        booking.note?.trim() ?? "",
        busyUntil,
        room === "none needed" ? null : room.id,
      ],
    );
    const appointment = (await findAppointment(db, created.rows[0]!.id))!;
    await noteChange(db, appointment.id, "booked", booking.by, now);
    if (appointment.status === "confirmed" && !booking.quiet) {
      const email = bookingConfirmed(config, appointment);
      await queueEmail(db, { kind: "booking_confirmed", ...email }, now);
    }
    return appointment;
  }).catch((error) => {
    throw explainOverlap(error, visitor !== null);
  });
}

async function endOfBreak(db: Db, serviceId: number, startsAt: Date): Promise<Date> {
  const service = await db.query<{ minutes: number }>(
    "SELECT duration_minutes + break_minutes AS minutes FROM services WHERE id = $1",
    [serviceId],
  );
  return new Date(startsAt.getTime() + service.rows[0]!.minutes * 60_000);
}

/** Turns "PostgreSQL refused an overlap" into words. Other errors stay as they are. */
export function explainOverlap(error: unknown, toVisitor: boolean): unknown {
  if (isOverlap(error, "specialist_is_free") || isOverlap(error, "room_is_free")) {
    return slotTaken();
  }
  if (!isOverlap(error, "patient_is_free")) return error;
  return new AppError(
    409,
    "patient_busy",
    // Someone who only knows a name and an email must not learn when that person is here.
    toVisitor
      ? {
          en: "This time cannot be booked with these details. Choose another time or call us.",
          ro: "Ora nu poate fi rezervată cu aceste date. Alegeți altă oră sau sunați-ne.",
        }
      : {
          en: "The patient already has an appointment at this time.",
          ro: "Pacientul are deja o programare la această oră.",
        },
  );
}

async function refuseTooMany(db: Db, email: string, now: Date) {
  const upcoming = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count
     FROM appointments a JOIN patients p ON p.id = a.patient_id
     WHERE lower(p.email) = lower($1) AND a.starts_at > $2
       AND a.status IN ('awaiting_payment', 'confirmed')`,
    [email.trim(), now],
  );
  if (upcoming.rows[0]!.count >= MAX_UPCOMING) {
    throw new AppError(409, "too_many", {
      en: "There are already many appointments with this email. Call us for another one.",
      ro: "Există deja multe programări cu acest email. Sunați-ne pentru încă una.",
    });
  }
}

const noAppointment = () =>
  notFound({ en: "This appointment does not exist.", ro: "Programarea nu există." });

/**
 * Finds an appointment this colleague may work with. For anyone else it "does not exist":
 * even the fact that somebody has an appointment is private.
 */
export async function findAppointmentFor(db: Db, user: User, id: number): Promise<Appointment> {
  const appointment = await findAppointment(db, id);
  const allowed =
    appointment && (user.role !== "specialist" || appointment.specialistUserId === user.id);
  if (!allowed) throw noAppointment();
  return appointment;
}

/** Finds the appointment behind a patient's link. */
export async function findAppointmentByKey(db: Db, key: string): Promise<Appointment> {
  const result = await db.query<Appointment>(`${SELECT_APPOINTMENTS} WHERE a.key = $1`, [key]);
  if (!result.rows[0]) throw noAppointment();
  return result.rows[0];
}

/** Everything one patient ever booked, the newest first. */
export async function listForPatient(db: Db, patientId: number): Promise<Appointment[]> {
  const result = await db.query<Appointment>(
    `${SELECT_APPOINTMENTS} WHERE a.patient_id = $1 ORDER BY a.starts_at DESC`,
    [patientId],
  );
  return result.rows;
}

/** Upcoming appointments of everyone who uses this email. */
export async function listUpcoming(db: Db, email: string, now: Date): Promise<Appointment[]> {
  const result = await db.query<Appointment>(
    `${SELECT_APPOINTMENTS}
     WHERE lower(p.email) = lower($1) AND a.starts_at > $2
       AND a.status IN ('awaiting_payment', 'confirmed')
     ORDER BY a.starts_at`,
    [email.trim(), now],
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

/** Cancels for a colleague, or for the patient when there is no user. */
export async function cancel(
  pool: Pool,
  { id, startsAt }: Appointment,
  user: User | null,
  config: Config,
  now: Date,
): Promise<Appointment> {
  return inTransaction(pool, async (db) => {
    // The conditions are part of the UPDATE, so two clicks at once cannot both succeed.
    const cancelled = await db.query(
      `UPDATE appointments
       SET status = 'cancelled', cancelled_at = $2, hold_expires_at = NULL
       WHERE id = $1 AND status IN ('awaiting_payment', 'confirmed') AND starts_at > $2`,
      [id, now],
    );
    if (cancelled.rowCount === 0) {
      throw new AppError(409, "cannot_cancel", {
        en: "This appointment can no longer be cancelled.",
        ro: "Programarea nu mai poate fi anulată.",
      });
    }

    const byPatient = user === null;
    const early = Date.parse(startsAt) - now.getTime() >= FREE_CANCELLATION;
    if (!byPatient || early) {
      await db.query(
        "UPDATE payments SET status = 'refund_due' WHERE appointment_id = $1 AND status = 'paid'",
        [id],
      );
    }
    await noteChange(db, id, "cancelled", user ?? "patient", now);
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
  pool: Pool,
  user: User,
  id: number,
  outcome: "completed" | "no_show",
  now: Date,
): Promise<Appointment> {
  await findAppointmentFor(pool, user, id);
  return inTransaction(pool, async (db) => {
    // Both outcomes can replace each other, in case someone pressed the wrong button.
    const updated = await db.query(
      `UPDATE appointments SET status = $2
       WHERE id = $1 AND status IN ('confirmed', 'completed', 'no_show')
         AND status <> $2 AND starts_at <= $3 AND payout_id IS NULL`,
      [id, outcome, now],
    );
    const appointment = (await findAppointment(db, id))!;
    if (updated.rowCount === 1) {
      await noteChange(db, id, outcome, user, now);
      await countProducts(db, id, outcome === "completed", user, now);
    } else if (appointment.status !== outcome) {
      await refuseAfterSalary(db, id);
      throw new AppError(409, "not_started", {
        en: "Attendance is noted after the start time.",
        ro: "Prezența se notează după ora de început.",
      });
    }
    return appointment;
  });
}

async function refuseAfterSalary(db: Db, id: number) {
  const paid = await db.query(
    "SELECT 1 FROM appointments WHERE id = $1 AND payout_id IS NOT NULL",
    [id],
  );
  if (paid.rowCount) {
    throw new AppError(409, "salary_paid", {
      en: "The specialist was already paid for this visit, so it cannot change.",
      ro: "Specialistul a fost deja plătit pentru această vizită, așa că nu se mai poate schimba.",
    });
  }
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

/** Visits that ended between an hour and three days ago. Older ones are not worth asking about. */
export async function appointmentsToReview(db: Db, now: Date): Promise<Appointment[]> {
  const result = await db.query<Appointment>(
    `${SELECT_APPOINTMENTS}
     WHERE a.status = 'completed' AND rv.rating IS NULL
       AND a.ends_at <= $1::timestamptz - interval '1 hour'
       AND a.ends_at > $1::timestamptz - interval '3 days'
       AND NOT EXISTS (SELECT 1 FROM emails WHERE once_key = 'review:' || a.id)`,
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
