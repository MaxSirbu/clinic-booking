import type { Db, Pool } from "../db/pool.ts";
import { inTransaction } from "../db/pool.ts";

export type Email = { to: string; subject: string; body: string };
/** A patient without an email is told by phone, so there is nothing to send. */
export type MaybeEmail = Omit<Email, "to"> & { to: string | null };
export type Mailer = { send(email: Email): Promise<void> };

export type EmailKind =
  | "booking_confirmed"
  | "booking_cancelled"
  | "booking_moved"
  | "time_is_free"
  | "reminder"
  | "review"
  | "paid_too_late"
  | "find_bookings"
  | "choose_password";

const MAX_ATTEMPTS = 6;
const MINUTE = 60_000;

/** Writes an email down for later. With a `onceKey`, a repeated email is ignored. */
export async function queueEmail(
  db: Db,
  email: MaybeEmail & { kind: EmailKind; onceKey?: string },
  now: Date,
) {
  if (email.to === null) return;
  await db.query(
    `INSERT INTO emails (kind, to_address, subject, body, once_key, next_attempt_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $6)
     ON CONFLICT (once_key) DO NOTHING`,
    [email.kind, email.to, email.subject, email.body, email.onceKey ?? null, now],
  );
}

/** Sends the oldest waiting email. Returns false when there is nothing to send. */
async function sendNext(pool: Pool, mailer: Mailer, now: Date): Promise<boolean> {
  return inTransaction(pool, async (db) => {
    // SKIP LOCKED: with two servers running, each takes a different email.
    const next = await db.query<Email & { id: number; attempts: number }>(
      `SELECT id, attempts, to_address AS "to", subject, body FROM emails
       WHERE status = 'pending' AND next_attempt_at <= $1
       ORDER BY next_attempt_at, id LIMIT 1
       FOR UPDATE SKIP LOCKED`,
      [now],
    );
    const email = next.rows[0];
    if (!email) return false;

    try {
      await mailer.send({ to: email.to, subject: email.subject, body: email.body });
      // The text is no longer needed, and it may hold a private link.
      await db.query(
        `UPDATE emails SET status = 'sent', sent_at = $2, attempts = attempts + 1,
                body = '', last_error = NULL
         WHERE id = $1`,
        [email.id, now],
      );
    } catch (error) {
      // Wait longer after every failure: 1, 2, 4, 8, 16 minutes.
      const attempts = email.attempts + 1;
      await db.query(
        `UPDATE emails SET attempts = $2, last_error = $3, next_attempt_at = $4, status = $5
         WHERE id = $1`,
        [
          email.id,
          attempts,
          error instanceof Error ? error.message : String(error),
          new Date(now.getTime() + 2 ** (attempts - 1) * MINUTE),
          attempts >= MAX_ATTEMPTS ? "failed" : "pending",
        ],
      );
    }
    return true;
  });
}

export async function sendWaitingEmails(pool: Pool, mailer: Mailer, now: Date) {
  while (await sendNext(pool, mailer, now)) {
    // Keep going until the queue is empty.
  }
}
