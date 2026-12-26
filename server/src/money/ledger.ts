import type { User } from "../auth/sessions.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { AppError, notFound } from "../errors.ts";
import type { LedgerEntry, LedgerReport } from "../schemas.ts";

export type NewEntry = {
  kind: "income" | "expense";
  category: LedgerEntry["category"];
  method: LedgerEntry["method"];
  amountCents: number;
  note?: string;
  appointmentId?: number;
  patientPackageId?: number;
  specialistId?: number;
  /** Null for money that moved without anyone at the clinic. */
  user: User | null;
};

export async function writeEntry(db: Db, entry: NewEntry, at: Date): Promise<number> {
  const added = await db.query<{ id: number }>(
    `INSERT INTO ledger (kind, category, method, amount_cents, note, appointment_id,
                         patient_package_id, specialist_id, user_id, happened_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
    [
      entry.kind,
      entry.category,
      entry.method,
      entry.amountCents,
      entry.note?.trim() ?? "",
      entry.appointmentId ?? null,
      entry.patientPackageId ?? null,
      entry.specialistId ?? null,
      entry.user?.id ?? null,
      at,
    ],
  );
  return added.rows[0]!.id;
}

const SELECT_ENTRIES = `
  SELECT l.id, l.kind, l.category, l.method, l.amount_cents AS "amountCents", l.note,
         l.appointment_id AS "appointmentId", l.happened_at AS "happenedAt",
         l.voided_at IS NOT NULL AS voided,
         u.full_name AS "userName", su.full_name AS "specialistName",
         NULLIF(btrim(p.first_name || ' ' || p.last_name), '') AS "patientName"
  FROM ledger l
  LEFT JOIN users u ON u.id = l.user_id
  LEFT JOIN specialists sp ON sp.id = l.specialist_id
  LEFT JOIN users su ON su.id = sp.user_id
  LEFT JOIN appointments a ON a.id = l.appointment_id
  LEFT JOIN patient_packages pp ON pp.id = l.patient_package_id
  LEFT JOIN patients p ON p.id = COALESCE(a.patient_id, pp.patient_id)
`;

export async function entriesOf(db: Db, appointmentId: number): Promise<LedgerEntry[]> {
  const result = await db.query<LedgerEntry>(
    `${SELECT_ENTRIES} WHERE l.appointment_id = $1 ORDER BY l.id`,
    [appointmentId],
  );
  return result.rows;
}

export type Period = { from: string; to: string };

/** The entries of a period (local days, both included) and what they add up to. */
export async function readLedger(db: Db, period: Period, timeZone: string): Promise<LedgerReport> {
  const result = await db.query<LedgerEntry>(
    `${SELECT_ENTRIES}
     WHERE l.happened_at >= $1::date::timestamp AT TIME ZONE $3
       AND l.happened_at < ($2::date + 1)::timestamp AT TIME ZONE $3
     ORDER BY l.happened_at DESC, l.id DESC`,
    [period.from, period.to, timeZone],
  );
  const valid = result.rows.filter((entry) => !entry.voided);
  const sum = (entries: LedgerEntry[], kind: LedgerEntry["kind"]) =>
    entries.reduce((total, e) => total + (e.kind === kind ? e.amountCents : 0), 0);
  const total = (entries: LedgerEntry[]) => ({
    incomeCents: sum(entries, "income"),
    expenseCents: sum(entries, "expense"),
  });
  return {
    entries: result.rows,
    ...total(valid),
    byMethod: [...Map.groupBy(valid, (e) => e.method)].map(([method, entries]) => ({
      method,
      ...total(entries),
    })),
    byCategory: [...Map.groupBy(valid, (e) => e.category)].map(([category, entries]) => ({
      category,
      ...total(entries),
    })),
  };
}

/** Takes back an entry that was a mistake, together with what it meant. */
export function voidEntry(pool: Pool, id: number, user: User, now: Date) {
  return inTransaction(pool, async (db) => {
    const found = await db.query<{ category: string; method: string; packageId: number | null }>(
      `SELECT category, method, patient_package_id AS "packageId" FROM ledger
       WHERE id = $1 AND voided_at IS NULL FOR UPDATE`,
      [id],
    );
    const entry = found.rows[0];
    if (!entry)
      throw notFound({ en: "This entry does not exist.", ro: "Înregistrarea nu există." });
    if (entry.method === "online") {
      throw new AppError(409, "online_payment", {
        en: "Money that was paid online cannot be crossed out. Return it instead.",
        ro: "Banii plătiți online nu se pot anula aici. Returnați-i.",
      });
    }
    if (entry.packageId !== null) await cancelPackage(db, entry.packageId, now);
    // The visits that this salary covered are waiting to be paid again.
    await db.query("UPDATE appointments SET payout_id = NULL WHERE payout_id = $1", [id]);
    await db.query("UPDATE ledger SET voided_at = $2, voided_by = $3 WHERE id = $1", [
      id,
      now,
      user.id,
    ]);
  });
}

async function cancelPackage(db: Db, id: number, now: Date) {
  // The same lock as when a visit uses the package, so the two cannot cross.
  await db.query("SELECT 1 FROM patient_packages WHERE id = $1 FOR UPDATE", [id]);
  const used = await db.query(
    `SELECT 1 FROM appointments
     WHERE patient_package_id = $1 AND status NOT IN ('cancelled', 'expired') LIMIT 1`,
    [id],
  );
  if (used.rowCount) {
    throw new AppError(409, "package_used", {
      en: "Visits already use this package. Take it off them first.",
      ro: "Abonamentul este deja folosit la vizite. Scoateți-l întâi de acolo.",
    });
  }
  await db.query("UPDATE patient_packages SET cancelled_at = $2 WHERE id = $1", [id, now]);
}
