import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { ReportView } from "../src/schemas.ts";
import {
  addPatient,
  addService,
  addSpecialist,
  addUser,
  type Clinic,
  openClinic,
  send,
} from "./support/clinic.ts";

let clinic: Clinic;
let admin: number;
let report: ReportView;

before(async () => {
  clinic = await openClinic();
  admin = await addUser(clinic, "Owner");
  const massage = await addService(clinic, { name: "Massage", price: 40_000 });
  const consultation = await addService(clinic, { name: "Consultation", price: 20_000 });
  const ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage, consultation] });
  await addSpecialist(clinic, { name: "Maria", serviceIds: [massage] });
  const ana = await addPatient(clinic, "Ana");
  const radu = await addPatient(clinic, "Radu");

  const visit = (patient: number, service: number, startsAt: string, status: string) =>
    clinic.pool.query(
      `INSERT INTO appointments (patient_id, specialist_id, service_id, starts_at, ends_at, busy_until,
                                 status, price_cents, deposit_cents, source, created_at,
                                 cancelled_at)
       SELECT $1, $2, id, $4, $4::timestamptz + interval '1 hour',
              $4::timestamptz + interval '1 hour', $5::text::appointment_status, price_cents, 0, 'online', $4,
              CASE WHEN $5::text = 'cancelled' THEN $4::timestamptz END
       FROM services WHERE id = $3`,
      [patient, ion, service, startsAt, status],
    );
  // Ana was here in February, so in March she comes back. Radu is new.
  await visit(ana, consultation, "2027-02-10T08:00:00Z", "completed");
  await visit(ana, massage, "2027-03-02T08:00:00Z", "completed");
  await visit(radu, consultation, "2027-03-02T09:00:00Z", "completed");
  await visit(radu, massage, "2027-03-03T08:00:00Z", "no_show");
  await visit(radu, massage, "2027-03-03T09:00:00Z", "cancelled");
  // Just before midnight in Chisinau: still the last day of the period.
  await visit(ana, massage, "2027-03-05T21:30:00Z", "completed");
  // Thursday away, so that week has 28 working hours instead of 35.
  await clinic.pool.query(
    `INSERT INTO time_off (specialist_id, starts_at, ends_at)
     VALUES ($1, '2027-03-03T22:00:00Z', '2027-03-04T22:00:00Z')`,
    [ion],
  );
  await clinic.pool.query(
    `INSERT INTO ledger (kind, category, method, amount_cents, happened_at) VALUES
       ('income', 'visit', 'cash', 40000, '2027-03-02T10:00:00Z'),
       ('expense', 'refund', 'cash', 5000, '2027-03-02T11:00:00Z'),
       ('expense', 'rent', 'transfer', 900000, '2027-03-02T11:00:00Z')`,
  );
  const response = await send(
    clinic,
    admin,
    "GET",
    "/api/admin/report?from=2027-03-01&to=2027-03-05",
  );
  assert.equal(response.statusCode, 200, response.body);
  report = response.json();
});
after(() => clinic.close());

test("counts visits by how they ended", () => {
  assert.equal(report.completed, 3);
  assert.equal(report.noShows, 1);
  assert.equal(report.cancelled, 1);
  assert.equal(report.averageCents, Math.round(100_000 / 3));
});

test("tells new patients from returning ones", () => {
  assert.equal(report.newPatients, 1);
  assert.equal(report.returningPatients, 1);
});

test("has one step for each day, with visits and the money that stayed", () => {
  assert.equal(report.step, "day");
  assert.deepEqual(
    report.steps.map((s) => [s.from, s.visits, s.incomeCents]),
    [
      ["2027-03-01", 0, 0],
      ["2027-03-02", 2, 35_000],
      ["2027-03-03", 0, 0],
      ["2027-03-04", 0, 0],
      ["2027-03-05", 1, 0],
    ],
  );
});

test("adds up services and specialists", () => {
  assert.deepEqual(
    report.services.map((s) => [s.name, s.visits, s.valueCents]),
    [
      ["Massage", 2, 80_000],
      ["Consultation", 1, 20_000],
    ],
  );
  // Four hours with patients (a missed visit also kept the hour busy) out of 28.
  assert.deepEqual(
    report.specialists.map((s) => [s.name, s.visits, s.busyPercent]),
    [
      ["Ion", 3, 14],
      ["Maria", 0, 0],
    ],
  );
});

test("longer periods use weeks and months, cut at the ends of the period", async () => {
  const read = async (from: string, to: string) =>
    (await send(clinic, admin, "GET", `/api/admin/report?from=${from}&to=${to}`)).json();
  const quarter = await read("2027-01-01", "2027-03-31");
  assert.equal(quarter.step, "week");
  assert.equal(quarter.steps[0].from, "2027-01-01");
  assert.equal(quarter.steps[0].to, "2027-01-03");
  const year = await read("2027-01-01", "2027-12-31");
  assert.equal(year.step, "month");
  assert.equal(year.steps.length, 12);
  assert.equal(year.steps[2].visits, 3);
});

test("refuses a period that is backwards or too long", async () => {
  for (const period of ["from=2027-03-05&to=2027-03-01", "from=2025-01-01&to=2027-01-01"]) {
    const response = await send(clinic, admin, "GET", `/api/admin/report?${period}`);
    assert.equal(response.statusCode, 400);
  }
});
