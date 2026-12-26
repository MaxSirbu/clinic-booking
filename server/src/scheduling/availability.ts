import type { Db } from "../db/pool.ts";
import { notFound } from "../errors.ts";
import { BOOKING_WINDOW, MIN_NOTICE, RECEPTION_WINDOW, SLOT_STEP } from "./rules.ts";
import { freeStarts, type Period } from "./slots.ts";

type Row = { startsAt: string; endsAt: string };

const toPeriod = (row: Row): Period => ({
  start: Date.parse(row.startsAt),
  end: Date.parse(row.endsAt),
});

/** The clock and the rules that decide which times are offered. */
export type Clinic = {
  timeZone: string;
  now: Date;
  /** The reception can book at the last minute, and for much later. */
  atReception?: boolean;
};

export type AvailabilityRequest = {
  serviceId: number;
  specialistId: number;
  /** First day, as YYYY-MM-DD in the clinic's time zone. */
  from: string;
  days: number;
  /** An appointment that is being moved does not stand in its own way, and keeps its length. */
  moving?: { id: number; minutes: number; breakMinutes: number };
};

/** Free start times for one service with one specialist, and how busy that person is. */
async function findFree(db: Db, request: AvailabilityRequest, clinic: Clinic) {
  const { serviceId, specialistId, moving } = request;
  const offer = await db.query<{ minutes: number; breakMinutes: number; needsRoom: boolean }>(
    `SELECT sv.duration_minutes AS minutes, sv.break_minutes AS "breakMinutes",
            EXISTS (SELECT 1 FROM service_rooms WHERE service_id = sv.id) AS "needsRoom"
     FROM specialist_services ss
     JOIN services sv ON sv.id = ss.service_id AND sv.active
     JOIN specialists sp ON sp.id = ss.specialist_id AND sp.active
     WHERE ss.specialist_id = $1 AND ss.service_id = $2`,
    [specialistId, serviceId],
  );
  const service = offer.rows[0];
  if (!service)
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
    [specialistId, request.from, request.days, clinic.timeZone],
  );
  if (shifts.rows.length === 0) return { starts: [], load: 0 };

  const periods = shifts.rows.map(toPeriod);
  const first = new Date(Math.min(...periods.map((p) => p.start)));
  // A break can go past the end of the last shift, and a room can be taken there.
  const last = new Date(Math.max(...periods.map((p) => p.end)) + 2 * 60 * 60_000);

  const busy = await db.query<Row>(
    `SELECT starts_at AS "startsAt", ends_at AS "endsAt" FROM time_off
     WHERE specialist_id = $1 AND tstzrange(starts_at, ends_at) && tstzrange($2, $3)
     UNION ALL
     SELECT starts_at, busy_until FROM appointments
     WHERE specialist_id = $1 AND tstzrange(starts_at, busy_until) && tstzrange($2, $3)
       AND status NOT IN ('cancelled', 'expired') AND id IS DISTINCT FROM $4`,
    [specialistId, first, last, moving?.id ?? null],
  );
  const rooms = service.needsRoom
    ? await busyRooms(db, serviceId, first, last, moving?.id ?? null)
    : null;

  const now = clinic.now.getTime();
  const starts = freeStarts({
    shifts: periods,
    busy: busy.rows.map(toPeriod),
    duration: (moving?.minutes ?? service.minutes) * 60_000,
    pause: (moving?.breakMinutes ?? service.breakMinutes) * 60_000,
    rooms,
    step: SLOT_STEP,
    bookable: clinic.atReception
      ? { start: now, end: now + RECEPTION_WINDOW }
      : { start: now + MIN_NOTICE, end: now + BOOKING_WINDOW },
  }).map((start) => new Date(start).toISOString());
  return { starts, load: busy.rows.length };
}

/** For every room where the service can be done, the times when it is taken. */
async function busyRooms(db: Db, serviceId: number, from: Date, to: Date, ignored: number | null) {
  const result = await db.query<Partial<Row> & { roomId: number }>(
    `SELECT r.id AS "roomId", a.starts_at AS "startsAt", a.busy_until AS "endsAt"
     FROM service_rooms sr
     JOIN rooms r ON r.id = sr.room_id AND r.active
     LEFT JOIN appointments a
       ON a.room_id = r.id AND a.status NOT IN ('cancelled', 'expired')
      AND tstzrange(a.starts_at, a.busy_until) && tstzrange($2, $3)
      AND a.id IS DISTINCT FROM $4
     WHERE sr.service_id = $1`,
    [serviceId, from, to, ignored],
  );
  const byRoom = Map.groupBy(result.rows, (row) => row.roomId);
  return [...byRoom.values()].map((rows) =>
    rows.filter((row): row is Row & { roomId: number } => Boolean(row.startsAt)).map(toPeriod),
  );
}

export async function findFreeStarts(db: Db, request: AvailabilityRequest, clinic: Clinic) {
  return (await findFree(db, request, clinic)).starts;
}

export type FreeTime = {
  startsAt: string;
  /** Who is free then. The least busy comes first, so the work is shared. */
  specialistIds: number[];
};

/** Free times with one specialist, or with anyone who offers the service. */
export async function findFreeTimes(
  db: Db,
  request: Omit<AvailabilityRequest, "specialistId"> & { specialistId: number | null },
  clinic: Clinic,
): Promise<FreeTime[]> {
  const { specialistId } = request;
  const ids = specialistId === null ? await whoOffers(db, request.serviceId) : [specialistId];
  const found = await Promise.all(
    ids.map(async (id) => ({
      id,
      ...(await findFree(db, { ...request, specialistId: id }, clinic)),
    })),
  );

  const times = new Map<string, number[]>();
  for (const { id, starts } of found.sort((a, b) => a.load - b.load)) {
    for (const start of starts) times.set(start, [...(times.get(start) ?? []), id]);
  }
  return [...times]
    .map(([startsAt, specialistIds]) => ({ startsAt, specialistIds }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

async function whoOffers(db: Db, serviceId: number) {
  const result = await db.query<{ id: number }>(
    `SELECT sp.id FROM specialist_services ss
     JOIN specialists sp ON sp.id = ss.specialist_id AND sp.active
     JOIN services sv ON sv.id = ss.service_id AND sv.active
     WHERE ss.service_id = $1 ORDER BY sp.id`,
    [serviceId],
  );
  return result.rows.map((row) => row.id);
}

/**
 * Picks a free room, or null when the service needs none. The rooms are locked in the same
 * order everywhere, so two bookings can never wait for each other forever.
 */
export async function pickRoom(
  db: Db,
  serviceId: number,
  period: { start: Date; end: Date },
  ignored: number | null = null,
): Promise<{ id: number } | "none needed" | "all taken"> {
  const rooms = await db.query<{ id: number }>(
    `SELECT r.id FROM rooms r JOIN service_rooms sr ON sr.room_id = r.id
     WHERE sr.service_id = $1 ORDER BY r.id FOR NO KEY UPDATE OF r`,
    [serviceId],
  );
  if (rooms.rows.length === 0) return "none needed";
  // Asked after the locks: the answer includes whoever was just before us.
  const free = await db.query<{ id: number }>(
    `SELECT r.id FROM rooms r
     WHERE r.id = ANY ($1::int[]) AND r.active AND NOT EXISTS (
       SELECT 1 FROM appointments a
       WHERE a.room_id = r.id AND a.status NOT IN ('cancelled', 'expired')
         AND tstzrange(a.starts_at, a.busy_until) && tstzrange($2, $3)
         AND a.id IS DISTINCT FROM $4)
     ORDER BY r.id LIMIT 1`,
    [rooms.rows.map((room) => room.id), period.start, period.end, ignored],
  );
  return free.rows[0] ?? "all taken";
}
