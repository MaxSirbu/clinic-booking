import type { Db } from "../db/pool.ts";
import type { Language, PatientDetails } from "../schemas.ts";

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
