import type { Context } from "../app.ts";
import type { Config } from "../config.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { queueEmail } from "../email/outbox.ts";
import { timeIsFree } from "../email/templates.ts";
import { AppError, notFound } from "../errors.ts";
import { findOrAddPatient } from "../patients/patients.ts";
import type { Language, PatientDetails, WaitingView } from "../schemas.ts";
import { localDate } from "./appointments.ts";
import { findFreeTimes } from "./availability.ts";
import { MAX_WAITING, WAITING_CHECK } from "./rules.ts";

export type WaitingRequest = {
  serviceId: number;
  specialistId: number | null;
  from: string;
  to: string;
};

export async function joinWaitingList(
  pool: Pool,
  request: WaitingRequest & { patient: PatientDetails & { language: Language } },
  now: Date,
) {
  const { patient, serviceId, specialistId, from, to } = request;
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
  if (days < 0 || days > 60) {
    throw new AppError(400, "bad_period", {
      en: "Choose a period of at most 60 days.",
      ro: "Alegeți o perioadă de cel mult 60 de zile.",
    });
  }
  await inTransaction(pool, async (db) => {
    const patientId = await findOrAddPatient(db, patient, patient.language, now);
    const waiting = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM waiting_list w JOIN patients p ON p.id = w.patient_id
       WHERE lower(p.email) = lower($1) AND w.notified_at IS NULL AND w.to_date >= $2::date`,
      [patient.email.trim(), now],
    );
    if (waiting.rows[0]!.count >= MAX_WAITING) {
      throw new AppError(409, "too_many", {
        en: "This email is already on the waiting list several times.",
        ro: "Acest email este deja de mai multe ori pe lista de așteptare.",
      });
    }
    const added = await db.query(
      `INSERT INTO waiting_list
         (patient_id, service_id, specialist_id, from_date, to_date, created_at, checked_at)
       SELECT $1, sv.id, $3, $4, $5, $6, $6 FROM services sv
       WHERE sv.id = $2 AND sv.active AND EXISTS (
         SELECT 1 FROM specialist_services ss
         JOIN specialists sp ON sp.id = ss.specialist_id AND sp.active
         WHERE ss.service_id = sv.id AND ($3::int IS NULL OR sp.id = $3))`,
      [patientId, serviceId, specialistId, from, to, now],
    );
    if (added.rowCount === 0)
      throw notFound({ en: "This service does not exist.", ro: "Serviciul nu există." });
  });
}

/** Everyone who still waits, and those who were told in the last month. */
export async function listWaiting(db: Db, now: Date): Promise<WaitingView[]> {
  const result = await db.query<WaitingView>(
    `SELECT w.id, w.from_date::text AS "from", w.to_date::text AS "to",
            w.created_at AS "createdAt", w.notified_at AS "notifiedAt",
            btrim(p.first_name || ' ' || p.last_name) AS "patientName",
            p.id AS "patientId", p.phone AS "patientPhone",
            sv.name AS "serviceName", sv.name_en AS "serviceNameEn",
            u.full_name AS "specialistName"
     FROM waiting_list w
     JOIN patients p ON p.id = w.patient_id
     JOIN services sv ON sv.id = w.service_id
     LEFT JOIN specialists sp ON sp.id = w.specialist_id
     LEFT JOIN users u ON u.id = sp.user_id
     WHERE (w.notified_at IS NULL AND w.to_date >= $1::date)
        OR w.notified_at > $1::timestamptz - interval '30 days'
     ORDER BY w.notified_at NULLS FIRST, w.created_at`,
    [now],
  );
  return result.rows;
}

export async function leaveWaitingList(db: Db, id: number) {
  const deleted = await db.query("DELETE FROM waiting_list WHERE id = $1", [id]);
  if (deleted.rowCount === 0)
    throw notFound({ en: "Nobody waits here any more.", ro: "Nu mai așteaptă nimeni aici." });
}

/**
 * Looks for free times for the people who wait, and writes to those who can book now.
 * Everyone who fits is told: the time goes to the first one who books it.
 */
export async function checkWaitingList({ pool, config, now }: Context) {
  const due = await pool.query<
    WaitingRequest & {
      id: number;
      email: string | null;
      name: string;
      language: Language | null;
      serviceName: string;
    }
  >(
    `SELECT w.id, w.service_id AS "serviceId", w.specialist_id AS "specialistId",
            greatest(w.from_date, $1::date)::text AS "from", w.to_date::text AS "to",
            p.email, p.language, btrim(p.first_name || ' ' || p.last_name) AS name,
            sv.name AS "serviceName"
     FROM waiting_list w
     JOIN patients p ON p.id = w.patient_id
     JOIN services sv ON sv.id = w.service_id
     WHERE w.notified_at IS NULL AND w.to_date >= $1::date AND w.checked_at <= $2
     ORDER BY w.checked_at LIMIT 20`,
    [await localDate(pool, now(), config.timeZone), new Date(now().getTime() - WAITING_CHECK)],
  );
  for (const { id, email, name, language, serviceName, ...request } of due.rows) {
    const found = await hasFreeTime(pool, request, config, now());
    await inTransaction(pool, async (db) => {
      await db.query(
        `UPDATE waiting_list SET checked_at = $2, notified_at = CASE WHEN $3 THEN $2::timestamptz END
         WHERE id = $1`,
        [id, now(), found],
      );
      if (found) {
        const text = timeIsFree(config, { name, language }, serviceName);
        await queueEmail(db, { kind: "time_is_free", to: email, ...text }, now());
      }
    });
  }
}

async function hasFreeTime(db: Db, request: WaitingRequest, config: Config, now: Date) {
  const { serviceId, specialistId, from, to } = request;
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
  try {
    const times = await findFreeTimes(
      db,
      { serviceId, specialistId, from, days },
      { timeZone: config.timeZone, now },
    );
    return times.length > 0;
  } catch (error) {
    // The specialist left or no longer does this. The reception sees the entry and decides.
    if (error instanceof AppError) return false;
    throw error;
  }
}
