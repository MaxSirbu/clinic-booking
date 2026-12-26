import type { User } from "../auth/sessions.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { AppError, notFound } from "../errors.ts";
import type { PayrollRow } from "../schemas.ts";
import { writeEntry } from "./ledger.ts";

/**
 * Visits that a specialist completed and was not paid for, up to a local day.
 * A visit from a package is worth its share of the package.
 */
const UNPAID_VISITS = `
  SELECT a.id, a.specialist_id,
         CASE WHEN pp.id IS NULL THEN a.price_cents - a.discount_cents
              ELSE round(pp.price_cents::numeric / pp.visits)::int END AS value_cents
  FROM appointments a LEFT JOIN patient_packages pp ON pp.id = a.patient_package_id
  WHERE a.status = 'completed' AND a.payout_id IS NULL
    AND a.starts_at < ($1::date + 1)::timestamp AT TIME ZONE $2
`;

export async function readPayroll(db: Db, until: string, timeZone: string): Promise<PayrollRow[]> {
  const result = await db.query<PayrollRow>(
    `WITH unpaid AS (${UNPAID_VISITS})
     SELECT sp.id AS "specialistId", u.full_name AS name,
            sp.pay_percent AS percent, sp.pay_fixed_cents AS "fixedCents",
            count(unpaid.id)::int AS visits,
            COALESCE(sum(unpaid.value_cents), 0)::int AS "valueCents",
            COALESCE(sum(round(unpaid.value_cents * sp.pay_percent / 100.0) + sp.pay_fixed_cents), 0)::int
              AS "earnedCents"
     FROM specialists sp
     JOIN users u ON u.id = sp.user_id
     LEFT JOIN unpaid ON unpaid.specialist_id = sp.id
     GROUP BY sp.id, u.full_name
     HAVING sp.active OR count(unpaid.id) > 0
     ORDER BY u.full_name`,
    [until, timeZone],
  );
  return result.rows;
}

export async function setRate(
  db: Db,
  specialistId: number,
  rate: { percent: number; fixedCents: number },
) {
  const updated = await db.query(
    "UPDATE specialists SET pay_percent = $2, pay_fixed_cents = $3 WHERE id = $1",
    [specialistId, rate.percent, rate.fixedCents],
  );
  if (updated.rowCount === 0) throw noSpecialist();
}

const noSpecialist = () =>
  notFound({ en: "This specialist does not exist.", ro: "Specialistul nu există." });

/** Notes that a specialist got the money for every unpaid visit up to a day. */
export function paySalary(
  pool: Pool,
  payment: { specialistId: number; until: string; method: "cash" | "card" | "transfer" },
  user: User,
  timeZone: string,
  now: Date,
) {
  const { specialistId, until, method } = payment;
  return inTransaction(pool, async (db) => {
    // Two people pressing the button at once must not pay twice.
    await db.query("SELECT 1 FROM specialists WHERE id = $1 FOR NO KEY UPDATE", [specialistId]);
    const row = (await readPayroll(db, until, timeZone)).find(
      (r) => r.specialistId === specialistId,
    );
    if (!row) throw noSpecialist();
    if (row.earnedCents === 0) {
      throw new AppError(409, "nothing_to_pay", {
        en: "There is nothing to pay.",
        ro: "Nu este nimic de plătit.",
      });
    }
    const entry = {
      kind: "expense",
      category: "salary",
      method,
      amountCents: row.earnedCents,
      specialistId,
      user,
    } as const;
    const payoutId = await writeEntry(db, entry, now);
    await db.query(
      `UPDATE appointments SET payout_id = $3
       WHERE id IN (SELECT id FROM (${UNPAID_VISITS}) AS unpaid WHERE specialist_id = $4)`,
      [until, timeZone, payoutId, specialistId],
    );
    return { amountCents: row.earnedCents };
  });
}
