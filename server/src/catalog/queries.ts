import type { Db } from "../db/pool.ts";

export type Service = {
  id: number;
  name: string;
  description: string;
  durationMinutes: number;
  priceCents: number;
  depositCents: number;
  active: boolean;
};

export type Specialist = {
  id: number;
  name: string;
  title: string;
  bio: string;
  active: boolean;
  serviceIds: number[];
};

const SERVICE_COLUMNS = `
  id, name, description, active,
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
    `SELECT s.id, u.full_name AS name, s.title, s.bio, s.active,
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
