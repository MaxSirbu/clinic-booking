import type { Db } from "../db/pool.ts";
import { notFound } from "../errors.ts";

export type Service = {
  id: number;
  name: string;
  nameEn: string;
  description: string;
  descriptionEn: string;
  durationMinutes: number;
  priceCents: number;
  depositCents: number;
  active: boolean;
};

export type Specialist = {
  id: number;
  name: string;
  title: string;
  titleEn: string;
  bio: string;
  bioEn: string;
  address: string;
  active: boolean;
  serviceIds: number[];
};

const SERVICE_COLUMNS = `
  id, name, description, active,
  name_en          AS "nameEn",
  description_en   AS "descriptionEn",
  duration_minutes AS "durationMinutes",
  price_cents      AS "priceCents",
  deposit_cents    AS "depositCents"
`;

export async function listServices(db: Db, options: { includeInactive: boolean }) {
  const result = await db.query<Service>(
    `SELECT ${SERVICE_COLUMNS} FROM services WHERE active OR $1 ORDER BY name`,
    [options.includeInactive],
  );
  return result.rows;
}

export async function listSpecialists(db: Db, options: { includeInactive: boolean }) {
  const result = await db.query<Specialist>(
    `SELECT s.id, u.full_name AS name, s.address, s.active,
            s.title, s.title_en AS "titleEn", s.bio, s.bio_en AS "bioEn",
            ARRAY(SELECT service_id FROM specialist_services
                  WHERE specialist_id = s.id ORDER BY service_id) AS "serviceIds"
     FROM specialists s
     JOIN users u ON u.id = s.user_id
     WHERE s.active OR $1
     ORDER BY u.full_name`,
    [options.includeInactive],
  );
  return result.rows;
}

/** The specialist profile behind a user account. */
export async function specialistIdOf(db: Db, userId: number): Promise<number> {
  const result = await db.query<{ id: number }>("SELECT id FROM specialists WHERE user_id = $1", [
    userId,
  ]);
  const id = result.rows[0]?.id;
  if (id === undefined)
    throw notFound({
      en: "This account has no specialist profile.",
      ro: "Contul nu are un profil de specialist.",
    });
  return id;
}
