import type { User } from "../auth/sessions.ts";
import type { Config } from "../config.ts";
import type { Pool } from "../db/pool.ts";
import { queueEmail } from "../email/outbox.ts";
import { seriesConfirmed } from "../email/templates.ts";
import { AppError } from "../errors.ts";
import { type Appointment, book } from "./appointments.ts";

export type Series = {
  patientId: number;
  serviceId: number;
  specialistId: number;
  /** The first appointment. The others are at the same local time. */
  startsAt: string;
  everyWeeks: number;
  times: number;
};

/**
 * Books a treatment that repeats. Days when the specialist is busy are skipped and reported,
 * because the reception would rather fix two dates than start again.
 */
export async function bookSeries(
  pool: Pool,
  series: Series,
  user: User,
  config: Config,
  now: Date,
): Promise<{ booked: Appointment[]; skipped: string[] }> {
  const { patientId, serviceId, specialistId } = series;
  // Adding weeks to the local time keeps 10:00 at 10:00 when the clocks change.
  const dates = await pool.query<{ startsAt: string }>(
    `SELECT (($1::timestamptz AT TIME ZONE $2) + make_interval(weeks => n * $3::int))
              AT TIME ZONE $2 AS "startsAt"
     FROM generate_series(0, $4::int - 1) AS n ORDER BY n`,
    [series.startsAt, config.timeZone, series.everyWeeks, series.times],
  );

  const booked: Appointment[] = [];
  const skipped: string[] = [];
  for (const { startsAt } of dates.rows) {
    const booking = { patient: { id: patientId }, serviceId, specialistId, startsAt };
    try {
      booked.push(
        await book(pool, { ...booking, askDeposit: false, by: user, quiet: true }, config, now),
      );
    } catch (error) {
      const busy = error instanceof AppError && ["slot_taken", "patient_busy"].includes(error.code);
      // The first date was just chosen from the free ones, so a problem there is a real one.
      if (!busy || booked.length === 0) throw error;
      skipped.push(startsAt);
    }
  }
  await queueEmail(pool, { kind: "booking_confirmed", ...seriesConfirmed(config, booked) }, now);
  return { booked, skipped };
}
