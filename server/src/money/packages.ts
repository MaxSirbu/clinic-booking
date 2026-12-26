import type { User } from "../auth/sessions.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { AppError, isUniqueViolation, notFound } from "../errors.ts";
import { localDate } from "../scheduling/appointments.ts";
import type { PackageInput, PackageView, PatientPackage } from "../schemas.ts";
import { writeEntry } from "./ledger.ts";

export async function listPackages(db: Db): Promise<PackageView[]> {
  const result = await db.query<PackageView>(
    `SELECT k.id, k.name, k.service_id AS "serviceId", sv.name AS "serviceName",
            sv.name_en AS "serviceNameEn", k.visits, k.price_cents AS "priceCents",
            k.valid_days AS "validDays", k.active
     FROM packages k JOIN services sv ON sv.id = k.service_id ORDER BY k.name`,
  );
  return result.rows;
}

export async function savePackage(db: Db, id: number | null, input: PackageInput) {
  const values = [
    input.name.trim(),
    input.serviceId,
    input.visits,
    input.priceCents,
    input.validDays,
    input.active,
  ];
  const query =
    id === null
      ? db.query<{ id: number }>(
          `INSERT INTO packages (name, service_id, visits, price_cents, valid_days, active)
           SELECT $1, id, $3, $4, $5, $6 FROM services WHERE id = $2 RETURNING id`,
          values,
        )
      : db.query<{ id: number }>(
          `UPDATE packages SET name = $1, service_id = $2, visits = $3, price_cents = $4,
                  valid_days = $5, active = $6
           WHERE id = $7 AND EXISTS (SELECT 1 FROM services WHERE id = $2) RETURNING id`,
          [...values, id],
        );
  const saved = await query.catch((error) => {
    if (isUniqueViolation(error, "packages_name_key")) {
      throw new AppError(409, "name_taken", {
        en: "There is already a package with this name.",
        ro: "Există deja un abonament cu acest nume.",
      });
    }
    throw error;
  });
  if (!saved.rows[0]) throw noPackage();
  return saved.rows[0];
}

const noPackage = () =>
  notFound({ en: "This package does not exist.", ro: "Abonamentul nu există." });

/** The packages a patient bought, with how many visits are used. */
export async function packagesOf(db: Db, patientId: number): Promise<PatientPackage[]> {
  const result = await db.query<PatientPackage>(
    `SELECT pp.id, pp.name, pp.service_id AS "serviceId", pp.visits,
            pp.price_cents AS "priceCents", pp.sold_at AS "soldAt",
            pp.expires_on::text AS "expiresOn",
            (SELECT count(*)::int FROM appointments a WHERE a.patient_package_id = pp.id
               AND a.status NOT IN ('cancelled', 'expired')) AS used
     FROM patient_packages pp
     WHERE pp.patient_id = $1 AND pp.cancelled_at IS NULL ORDER BY pp.id DESC`,
    [patientId],
  );
  return result.rows;
}

export function sellPackage(
  pool: Pool,
  sale: { patientId: number; packageId: number; method: "cash" | "card" | "transfer" },
  user: User,
  timeZone: string,
  now: Date,
) {
  return inTransaction(pool, async (db) => {
    const today = await localDate(db, now, timeZone);
    const sold = await db.query<{ id: number; name: string; priceCents: number }>(
      `INSERT INTO patient_packages
         (patient_id, service_id, name, visits, price_cents, sold_at, expires_on)
       SELECT p.id, k.service_id, k.name, k.visits, k.price_cents, $3, $4::date + k.valid_days
       FROM packages k, patients p
       WHERE k.id = $2 AND k.active AND p.id = $1 AND p.erased_at IS NULL
       RETURNING id, name, price_cents AS "priceCents"`,
      [sale.patientId, sale.packageId, now, today],
    );
    const bought = sold.rows[0];
    if (!bought) throw noPackage();
    if (bought.priceCents > 0) {
      const entry = {
        kind: "income",
        category: "package",
        method: sale.method,
        amountCents: bought.priceCents,
        note: bought.name,
        patientPackageId: bought.id,
        user,
      } as const;
      await writeEntry(db, entry, now);
    }
    return { id: bought.id };
  });
}
