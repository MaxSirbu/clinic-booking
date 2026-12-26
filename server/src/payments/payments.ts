import type { Context } from "../app.ts";
import type { User } from "../auth/sessions.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { queueEmail } from "../email/outbox.ts";
import { bookingConfirmed, paidTooLate } from "../email/templates.ts";
import { AppError, isOverlap, notFound } from "../errors.ts";
import { writeEntry } from "../money/ledger.ts";
import { type Appointment, findAppointment } from "../scheduling/appointments.ts";
import { noteChange } from "../scheduling/history.ts";
import { PAYMENT_TIME } from "../scheduling/rules.ts";

const MINUTE = 60_000;

/** The address where the patient pays the deposit. Asking again returns the same page. */
export async function startPayment(ctx: Context, appointment: Appointment): Promise<string> {
  const { pool, config, payments } = ctx;
  const { id } = appointment;
  const now = ctx.now();
  if (!payments)
    throw new AppError(409, "payments_off", {
      en: "Online payment is not available.",
      ro: "Plata online nu este disponibilă.",
    });

  const existing = await findCheckoutUrl(pool, id);
  if (appointment.status === "awaiting_payment" && existing) return existing;

  // Stripe wants at least 30 minutes for a payment page, so a hold that is
  // almost over gets its full time back.
  const held = await pool.query<{ until: string }>(
    `UPDATE appointments
     SET hold_expires_at = CASE WHEN hold_expires_at < $2 THEN $3 ELSE hold_expires_at END
     WHERE id = $1 AND status = 'awaiting_payment' AND hold_expires_at > $4
     RETURNING hold_expires_at AS until`,
    [id, new Date(now.getTime() + 31 * MINUTE), new Date(now.getTime() + PAYMENT_TIME), now],
  );
  if (!held.rows[0]) {
    throw new AppError(409, "nothing_to_pay", {
      en: "There is nothing left to pay for this appointment.",
      ro: "Pentru această programare nu mai este nimic de plătit.",
    });
  }

  const { sessionId, url } = await payments.createCheckout({
    appointmentId: id,
    key: appointment.key,
    amountCents: appointment.depositCents,
    currency: config.currency,
    email: appointment.patientEmail,
    language: appointment.patientLanguage ?? config.language,
    expiresAt: new Date(held.rows[0].until),
  });
  await pool.query(
    `INSERT INTO payments (appointment_id, session_id, checkout_url, amount_cents, currency, created_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (appointment_id) DO NOTHING`,
    [id, sessionId, url, appointment.depositCents, config.currency, now],
  );
  return (await findCheckoutUrl(pool, id))!;
}

async function findCheckoutUrl(db: Db, appointmentId: number) {
  const result = await db.query<{ url: string }>(
    "SELECT checkout_url AS url FROM payments WHERE appointment_id = $1",
    [appointmentId],
  );
  return result.rows[0]?.url ?? null;
}

/**
 * Called when the provider says a payment arrived. The same message can come several times,
 * or long after the appointment was cancelled, so every case has an answer here.
 */
export async function recordPayment({ pool, config, now }: Context, sessionId: string) {
  await inTransaction(pool, async (db) => {
    const found = await db.query<{ appointmentId: number }>(
      `SELECT appointment_id AS "appointmentId" FROM payments WHERE session_id = $1`,
      [sessionId],
    );
    const id = found.rows[0]?.appointmentId;
    if (id === undefined) return;

    // Cancelling locks the appointment first and the payment second. The same order here
    // means the two can never wait for each other forever.
    await db.query("SELECT 1 FROM appointments WHERE id = $1 FOR UPDATE", [id]);
    const paid = await db.query<{ amountCents: number }>(
      `UPDATE payments SET status = 'paid', paid_at = $2
       WHERE appointment_id = $1 AND status = 'pending'
       RETURNING amount_cents AS "amountCents"`,
      [id, now()],
    );
    const deposit = paid.rows[0];
    if (!deposit) return; // This message was already handled.
    const entry = { ...deposit, method: "online", appointmentId: id, user: null } as const;
    await writeEntry(db, { kind: "income", category: "deposit", ...entry }, now());

    await noteChange(db, id, "paid", "patient", now());
    const confirmed = await confirm(db, id, now());
    const appointment = (await findAppointment(db, id))!;
    if (confirmed) {
      const email = bookingConfirmed(config, appointment);
      await queueEmail(db, { kind: "booking_confirmed", ...email }, now());
    } else {
      await db.query("UPDATE payments SET status = 'refund_due' WHERE appointment_id = $1", [id]);
      await queueEmail(db, { kind: "paid_too_late", ...paidTooLate(config, appointment) }, now());
    }
  });
}

/** Confirms a paid appointment. An expired one gets its time back only if it is still free. */
async function confirm(db: Db, id: number, now: Date): Promise<boolean> {
  await db.query("SAVEPOINT before_confirm");
  try {
    const updated = await db.query(
      `UPDATE appointments SET status = 'confirmed', hold_expires_at = NULL
       WHERE id = $1 AND (status = 'awaiting_payment' OR (status = 'expired' AND starts_at > $2))`,
      [id, now],
    );
    return updated.rowCount === 1;
  } catch (error) {
    const taken = ["specialist_is_free", "patient_is_free", "room_is_free"];
    if (!taken.some((rule) => isOverlap(error, rule))) throw error;
    await db.query("ROLLBACK TO SAVEPOINT before_confirm");
    return false;
  }
}

/** Frees the times that were held for a deposit nobody paid. */
export async function expireUnpaid(db: Db, now: Date) {
  await db.query(
    `WITH expired AS (
       UPDATE appointments SET status = 'expired', hold_expires_at = NULL
       WHERE status = 'awaiting_payment' AND hold_expires_at <= $1 RETURNING id)
     INSERT INTO appointment_changes (appointment_id, kind, actor, created_at)
     SELECT id, 'expired', 'system', $1 FROM expired`,
    [now],
  );
}

/** The reception returns the money at the provider, then notes it here. */
export async function markRefunded(pool: Pool, appointmentId: number, user: User, now: Date) {
  await inTransaction(pool, async (db) => {
    const updated = await db.query<{ amountCents: number }>(
      `UPDATE payments SET status = 'refunded'
       WHERE appointment_id = $1 AND status = 'refund_due' RETURNING amount_cents AS "amountCents"`,
      [appointmentId],
    );
    const refund = updated.rows[0];
    if (!refund)
      throw notFound({ en: "There is no refund to make.", ro: "Nu există o returnare de făcut." });
    const entry = { ...refund, method: "online", appointmentId, user } as const;
    await writeEntry(db, { kind: "expense", category: "refund", ...entry }, now);
  });
}
