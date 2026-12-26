import { type Static, Type } from "typebox";
import { Value } from "typebox/value";
import { insertSpecialist, SpecialistProfile, saveWorkingHours } from "./admin/specialists.ts";
import { createPasswordLink } from "./auth/password-links.ts";
import type { Config } from "./config.ts";
import { inTransaction, type Pool } from "./db/pool.ts";
import { Shift } from "./schemas.ts";

const { name, title, bio, address } = SpecialistProfile.properties;
const English = Type.Optional(Type.String({ maxLength: 1000 }));
const Email = Type.String({ pattern: "^[^@\\s]+@[^@\\s]+$", maxLength: 254 });
const strict = { additionalProperties: false };

const ClinicFile = Type.Object(
  {
    reception: Type.Object({ name, email: Email }, strict),
    services: Type.Array(
      Type.Object(
        {
          name,
          nameEn: English,
          description: Type.String(),
          descriptionEn: English,
          durationMinutes: Type.Integer({ minimum: 5, maximum: 480 }),
          price: Type.Number({ minimum: 0 }),
          deposit: Type.Number({ minimum: 0 }),
        },
        strict,
      ),
    ),
    specialists: Type.Array(
      Type.Object(
        {
          name,
          email: Email,
          title,
          titleEn: English,
          bio,
          bioEn: English,
          address,
          services: Type.Array(Type.String()),
          workingHours: Type.Array(Shift),
        },
        strict,
      ),
    ),
  },
  strict,
);
type ClinicFile = Static<typeof ClinicFile>;

function read(data: unknown): ClinicFile {
  const problem = Value.Errors(ClinicFile, data)[0];
  if (problem)
    throw new Error(
      `The clinic file is wrong at ${problem.instancePath || "/"}: ${problem.message}`,
    );
  return data as ClinicFile;
}

/** Returns the link with which the reception chooses its password. */
export async function setUpClinic(pool: Pool, data: unknown, config: Config, now = new Date()) {
  const clinic = read(data);

  return inTransaction(pool, async (db) => {
    const existing = await db.query("SELECT 1 FROM users LIMIT 1");
    if (existing.rowCount !== 0) throw new Error("The database already has accounts.");

    const serviceIds = new Map<string, number>();
    for (const service of clinic.services) {
      const added = await db.query<{ id: number }>(
        `INSERT INTO services (name, name_en, description, description_en,
                               duration_minutes, price_cents, deposit_cents)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [
          service.name,
          service.nameEn ?? "",
          service.description,
          service.descriptionEn ?? "",
          service.durationMinutes,
          Math.round(service.price * 100),
          Math.round(service.deposit * 100),
        ],
      );
      serviceIds.set(service.name, added.rows[0]!.id);
    }

    for (const person of clinic.specialists) {
      const { id } = await insertSpecialist(db, {
        ...person,
        titleEn: person.titleEn ?? "",
        bioEn: person.bioEn ?? "",
        active: true,
        serviceIds: person.services.map((service) => {
          const id = serviceIds.get(service);
          if (id === undefined)
            throw new Error(`${person.name} offers "${service}", which is not listed.`);
          return id;
        }),
      });
      await saveWorkingHours(db, id, person.workingHours);
    }

    const reception = await db.query<{ id: number }>(
      "INSERT INTO users (email, full_name, role) VALUES ($1, $2, 'admin') RETURNING id",
      [clinic.reception.email, clinic.reception.name],
    );
    return createPasswordLink(db, reception.rows[0]!.id, "invited", config, now);
  });
}
