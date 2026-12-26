import type { User } from "../auth/sessions.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { AppError } from "../errors.ts";
import { localDate } from "../scheduling/appointments.ts";
import type { BillView } from "../schemas.ts";
import { entriesOf, writeEntry } from "./ledger.ts";
import { packagesOf } from "./packages.ts";

type DeskMethod = "cash" | "card" | "transfer";

/** What an appointment costs, what was paid, and what is left to pay. */
export async function readBill(db: Db, id: number, today: string): Promise<BillView> {
  const found = await db.query<{
    status: string;
    startsOn: string;
    patientId: number;
    serviceId: number;
    priceCents: number;
    discountCents: number;
    packageId: number | null;
  }>(
    `SELECT status, starts_at::date::text AS "startsOn", patient_id AS "patientId",
            service_id AS "serviceId", price_cents AS "priceCents",
            discount_cents AS "discountCents", patient_package_id AS "packageId"
     FROM appointments WHERE id = $1`,
    [id],
  );
  const a = found.rows[0]!;
  const entries = await entriesOf(db, id);
  const paidCents = entries
    .filter((entry) => !entry.voided)
    .reduce((sum, e) => sum + (e.kind === "income" ? e.amountCents : -e.amountCents), 0);
  const packages = await packagesOf(db, a.patientId);
  const active = a.status !== "cancelled" && a.status !== "expired";
  const costCents = active && a.packageId === null ? a.priceCents - a.discountCents : 0;
  return {
    priceCents: a.priceCents,
    discountCents: a.discountCents,
    paidCents,
    dueCents: Math.max(0, costCents - paidCents),
    package: packages.find((p) => p.id === a.packageId) ?? null,
    usable: active
      ? packages.filter(
          (p) =>
            p.id !== a.packageId &&
            p.serviceId === a.serviceId &&
            p.used < p.visits &&
            p.expiresOn >= today,
        )
      : [],
    entries,
  };
}

/** Changes a bill while nobody else can, and returns the new one. */
function changeBill(
  pool: Pool,
  id: number,
  timeZone: string,
  now: Date,
  change: (db: Db, bill: BillView) => Promise<void>,
): Promise<BillView> {
  return inTransaction(pool, async (db) => {
    await db.query("SELECT 1 FROM appointments WHERE id = $1 FOR UPDATE", [id]);
    const today = await localDate(db, now, timeZone);
    await change(db, await readBill(db, id, today));
    return readBill(db, id, today);
  });
}

const tooMuch = () =>
  new AppError(409, "too_much", {
    en: "This is more than what is left to pay.",
    ro: "Suma este mai mare decât ce a rămas de plată.",
  });

export const takePayment = (
  pool: Pool,
  id: number,
  payment: { amountCents: number; method: DeskMethod },
  user: User,
  timeZone: string,
  now: Date,
) =>
  changeBill(pool, id, timeZone, now, async (db, bill) => {
    if (payment.amountCents > bill.dueCents) throw tooMuch();
    const entry = {
      kind: "income",
      category: "visit",
      ...payment,
      appointmentId: id,
      user,
    } as const;
    await writeEntry(db, entry, now);
  });

/** Money given back at the desk. What was paid online is returned online, on another page. */
export const giveBack = (
  pool: Pool,
  id: number,
  refund: { amountCents: number; method: DeskMethod },
  user: User,
  timeZone: string,
  now: Date,
) =>
  changeBill(pool, id, timeZone, now, async (db, bill) => {
    const atDesk = bill.entries
      .filter((e) => !e.voided && e.method !== "online")
      .reduce((sum, e) => sum + (e.kind === "income" ? e.amountCents : -e.amountCents), 0);
    if (refund.amountCents > atDesk) {
      throw new AppError(409, "too_much", {
        en: "This is more than what was paid at the clinic.",
        ro: "Suma este mai mare decât ce s-a plătit la clinică.",
      });
    }
    const entry = {
      kind: "expense",
      category: "refund",
      ...refund,
      appointmentId: id,
      user,
    } as const;
    await writeEntry(db, entry, now);
  });

export const setDiscount = (
  pool: Pool,
  id: number,
  discountCents: number,
  timeZone: string,
  now: Date,
) =>
  changeBill(pool, id, timeZone, now, async (db, bill) => {
    if (discountCents > bill.priceCents - bill.paidCents) throw tooMuch();
    await db.query("UPDATE appointments SET discount_cents = $2 WHERE id = $1", [
      id,
      discountCents,
    ]);
  });

/** Pays for the visit with a package, or stops doing so when the package is null. */
export const usePackage = (
  pool: Pool,
  id: number,
  packageId: number | null,
  timeZone: string,
  now: Date,
) =>
  changeBill(pool, id, timeZone, now, async (db) => {
    if (packageId !== null) {
      // Two visits must not take the last place of the same package.
      await db.query("SELECT 1 FROM patient_packages WHERE id = $1 FOR UPDATE", [packageId]);
      const bill = await readBill(db, id, await localDate(db, now, timeZone));
      if (bill.package?.id === packageId) return;
      if (!bill.usable.some((p) => p.id === packageId)) {
        throw new AppError(409, "package_unusable", {
          en: "This package cannot pay for the visit: it is used up, too old or for another service.",
          ro: "Abonamentul nu poate acoperi vizita: s-a terminat, a expirat sau este pentru alt serviciu.",
        });
      }
      if (bill.paidCents > 0) {
        throw new AppError(409, "already_paid", {
          en: "Something was already paid for this visit. Give the money back first.",
          ro: "Pentru această vizită s-a plătit deja ceva. Returnați întâi banii.",
        });
      }
    }
    await db.query("UPDATE appointments SET patient_package_id = $2 WHERE id = $1", [
      id,
      packageId,
    ]);
  });
