import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { AppError, notFound } from "../errors.ts";
import type {
  Language,
  PatientCard,
  PatientDetails,
  PatientList,
  PatientRow,
  PatientUpdate,
  VisitHistory,
} from "../schemas.ts";

const tidy = (name: string) => name.trim().replace(/\s+/g, " ");

/**
 * The record of someone who books online. A returning patient is recognised by email and name,
 * and nothing in the answer says whether that happened: it would tell a stranger too.
 */
export async function findOrAddPatient(
  db: Db,
  person: PatientDetails,
  language: Language,
  now: Date,
): Promise<number> {
  const saved = await db.query<{ id: number }>(
    `INSERT INTO patients (first_name, last_name, email, phone, language, consent_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $6)
     ON CONFLICT (lower(email), lower(first_name), lower(last_name))
     DO UPDATE SET phone = excluded.phone, language = excluded.language,
                   consent_at = excluded.consent_at
     RETURNING id`,
    [
      tidy(person.firstName),
      tidy(person.lastName),
      person.email.trim(),
      person.phone.trim(),
      language,
      now,
    ],
  );
  return saved.rows[0]!.id;
}

export async function addPatient(
  db: Db,
  person: Omit<PatientDetails, "email"> & { email: string | null },
  now: Date,
): Promise<number> {
  const added = await db.query<{ id: number }>(
    `INSERT INTO patients (first_name, last_name, email, phone, created_at)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [
      tidy(person.firstName),
      tidy(person.lastName),
      person.email?.trim() ?? null,
      person.phone.trim(),
      now,
    ],
  );
  return added.rows[0]!.id;
}

export const PATIENTS_PER_PAGE = 50;

/** Patients with their numbers: how often they came, and how often they did not. */
export async function listPatients(
  db: Db,
  filter: { search: string; tag?: string; offset: number; limit?: number | null },
): Promise<PatientList> {
  // strpos looks for the exact text, so % and _ have no special meaning here.
  const result = await db.query<PatientRow & { total: number }>(
    `WITH found AS (
       SELECT id, btrim(first_name || ' ' || last_name) AS name, email, phone, tags,
              count(*) OVER ()::int AS total
       FROM patients
       WHERE erased_at IS NULL
         AND strpos(lower(concat_ws(' ', first_name, last_name, email, phone)), lower($1)) > 0
         AND ($2::text IS NULL OR $2 = ANY (tags))
       ORDER BY first_name, last_name, id OFFSET $3 LIMIT $4)
     SELECT found.*, count(a.id) FILTER (WHERE a.status = 'completed')::int AS visits,
            count(a.id) FILTER (WHERE a.status = 'no_show')::int AS "noShows",
            max(a.starts_at) FILTER (WHERE a.status = 'completed') AS "lastVisit"
     FROM found LEFT JOIN appointments a ON a.patient_id = found.id
     GROUP BY found.id, found.name, found.email, found.phone, found.tags, found.total
     ORDER BY found.name, found.id`,
    [
      filter.search.trim(),
      filter.tag ?? null,
      filter.offset,
      filter.limit === null ? null : (filter.limit ?? PATIENTS_PER_PAGE),
    ],
  );
  const tags = await db.query<{ tag: string }>(
    "SELECT DISTINCT unnest(tags) AS tag FROM patients ORDER BY tag",
  );
  return {
    total: result.rows[0]?.total ?? 0,
    patients: result.rows,
    tags: tags.rows.map((row) => row.tag),
  };
}

const noPatient = () =>
  notFound({ en: "This patient does not exist.", ro: "Pacientul nu există." });

export async function findCard(db: Db, id: number) {
  const result = await db.query<Omit<PatientCard, "appointments" | "packages">>(
    `SELECT id, first_name AS "firstName", last_name AS "lastName", email, phone, notes, tags,
            created_at AS "createdAt"
     FROM patients WHERE id = $1 AND erased_at IS NULL`,
    [id],
  );
  if (!result.rows[0]) throw noPatient();
  return result.rows[0];
}

export async function updatePatient(db: Db, id: number, patient: PatientUpdate) {
  const updated = await db.query(
    `UPDATE patients SET first_name = $2, last_name = $3, email = $4, phone = $5,
            notes = $6, tags = $7
     WHERE id = $1 AND erased_at IS NULL`,
    [
      id,
      tidy(patient.firstName),
      tidy(patient.lastName),
      patient.email?.trim() ?? null,
      patient.phone.trim(),
      patient.notes.trim(),
      [...new Set(patient.tags.map(tidy).filter(Boolean))].sort(),
    ],
  );
  if (updated.rowCount === 0) throw noPatient();
}

export function erasePatient(pool: Pool, id: number, now: Date) {
  return inTransaction(pool, async (db) => {
    // The lock is the one that booking takes, so no new appointment can slip in.
    const found = await db.query<{ email: string | null }>(
      "SELECT email FROM patients WHERE id = $1 AND erased_at IS NULL FOR UPDATE",
      [id],
    );
    if (!found.rows[0]) throw noPatient();
    const active = await db.query(
      `SELECT 1 FROM appointments
       WHERE patient_id = $1 AND (status = 'awaiting_payment'
             OR (status = 'confirmed' AND starts_at > $2)) LIMIT 1`,
      [id, now],
    );
    if (active.rowCount) {
      throw new AppError(409, "has_appointments", {
        en: "The patient has upcoming appointments. Cancel them first.",
        ro: "Pacientul are programări viitoare. Anulați-le întâi.",
      });
    }
    await db.query(
      `UPDATE patients SET first_name = '?', last_name = '', email = NULL, phone = '',
              notes = '', tags = '{}', consent_at = NULL, erased_at = $2
       WHERE id = $1`,
      [id, now],
    );
    await db.query(
      `UPDATE appointments SET patient_note = '', recommendations = '', key = gen_random_uuid()
       WHERE patient_id = $1`,
      [id],
    );
    await db.query(
      `UPDATE reviews SET comment = ''
       WHERE appointment_id IN (SELECT id FROM appointments WHERE patient_id = $1)`,
      [id],
    );
    await db.query("DELETE FROM waiting_list WHERE patient_id = $1", [id]);
    // Relatives can share the address, and their emails are not part of this wish.
    await db.query(
      `DELETE FROM emails WHERE lower(to_address) = lower($1)
         AND NOT EXISTS (SELECT 1 FROM patients WHERE lower(email) = lower($1))`,
      [found.rows[0].email],
    );
  });
}

/** For whoever treats the patient: notes, and what was done and recommended before. */
export async function readHistory(
  db: Db,
  appointment: { id: number; patientId: number; startsAt: string },
): Promise<VisitHistory> {
  const patient = await db.query<{ notes: string; tags: string[] }>(
    "SELECT notes, tags FROM patients WHERE id = $1",
    [appointment.patientId],
  );
  const visits = await db.query<VisitHistory["visits"][number]>(
    `SELECT a.id, a.starts_at AS "startsAt", a.recommendations,
            sv.name AS "serviceName", sv.name_en AS "serviceNameEn",
            u.full_name AS "specialistName"
     FROM appointments a
     JOIN services sv ON sv.id = a.service_id
     JOIN specialists sp ON sp.id = a.specialist_id
     JOIN users u ON u.id = sp.user_id
     WHERE a.patient_id = $1 AND a.status = 'completed' AND a.starts_at < $2
     ORDER BY a.starts_at DESC LIMIT 20`,
    [appointment.patientId, appointment.startsAt],
  );
  return { ...patient.rows[0]!, visits: visits.rows };
}
