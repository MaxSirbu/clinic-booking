import type { Db } from "../db/pool.ts";
import { notFound } from "../errors.ts";
import { BOOKING_WINDOW, MIN_NOTICE, SLOT_STEP } from "./rules.ts";
import { freeStarts, type Period } from "./slots.ts";

type Row = { startsAt: string; endsAt: string };

const toPeriod = (row: Row): Period => ({
  start: Date.parse(row.startsAt),
  end: Date.parse(row.endsAt),
});

export type AvailabilityRequest = {
  serviceId: number;
  specialistId: number;
  /** First day, as YYYY-MM-DD in the clinic's time zone. */
  from: string;
  days: number;
};

/** Free start times for one service with one specialist. */
export async function findFreeStarts(
  db: Db,
  request: AvailabilityRequest,
  clinic: { timeZone: string; now: Date },
): Promise<string[]> {
  const offer = await db.query<{ minutes: number }>(
    `SELECT sv.duration_minutes AS minutes
     FROM specialist_services ss
     JOIN services sv ON sv.id = ss.service_id AND sv.active
     JOIN specialists sp ON sp.id = ss.specialist_id AND sp.active
     WHERE ss.specialist_id = $1 AND ss.service_id = $2`,
    [request.specialistId, request.serviceId],
  );
  const minutes = offer.rows[0]?.minutes;
  if (minutes === undefined)
    throw notFound({
      en: "The specialist does not offer this service.",
      ro: "Specialistul nu oferă acest serviciu.",
    });

  // PostgreSQL turns "Monday, 09:00 in Chisinau" into an exact moment, daylight saving included.
  const shifts = await db.query<Row>(
    `SELECT (day + h.start_time) AT TIME ZONE $4 AS "startsAt",
            (day + h.end_time)   AT TIME ZONE $4 AS "endsAt"
     FROM (SELECT $2::date + n AS day FROM generate_series(0, $3::int - 1) AS n) AS days
     JOIN working_hours h
       ON h.specialist_id = $1 AND h.weekday = extract(isodow FROM day)`,
    [request.specialistId, request.from, request.days, clinic.timeZone],
  );
  if (shifts.rows.length === 0) return [];

  const periods = shifts.rows.map(toPeriod);
  const first = new Date(Math.min(...periods.map((p) => p.start)));
  const last = new Date(Math.max(...periods.map((p) => p.end)));

  const busy = await db.query<Row>(
    `SELECT starts_at AS "startsAt", ends_at AS "endsAt" FROM time_off
     WHERE specialist_id = $1 AND tstzrange(starts_at, ends_at) && tstzrange($2, $3)
     UNION ALL
     SELECT starts_at, ends_at FROM appointments
     WHERE specialist_id = $1 AND tstzrange(starts_at, ends_at) && tstzrange($2, $3)
       AND status NOT IN ('cancelled', 'expired')`,
    [request.specialistId, first, last],
  );

  const now = clinic.now.getTime();
  return freeStarts({
    shifts: periods,
    busy: busy.rows.map(toPeriod),
    duration: minutes * 60_000,
    step: SLOT_STEP,
    bookable: { start: now + MIN_NOTICE, end: now + BOOKING_WINDOW },
  }).map((start) => new Date(start).toISOString());
}
