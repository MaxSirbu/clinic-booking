import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import {
  addService,
  addSpecialist,
  addUser,
  bookOnline,
  type Clinic,
  MONDAY_8AM,
  openClinic,
  send,
} from "./support/clinic.ts";

let clinic: Clinic;
let admin: number;
let desk: number;
let massage: number;
let ion: number;

before(async () => {
  clinic = await openClinic();
  admin = await addUser(clinic, "Owner");
  desk = await addUser(clinic, "Vera", "reception");
  massage = await addService(clinic, { name: "Massage", minutes: 60, price: 40_000 });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("TRUNCATE patients, appointments, packages, ledger, emails CASCADE");
});
after(() => clinic.close());

const HOURS = ["07", "08", "09", "11", "12", "13", "14"];

/** Books a visit on Tuesday, the first at 09:00. */
async function visit(name = "Ana", turn = 0) {
  const startsAt = `2027-03-02T${HOURS[turn]}:00:00.000Z`;
  const booked = await bookOnline(clinic, name, {
    serviceId: massage,
    specialistId: ion,
    startsAt,
  });
  assert.equal(booked.statusCode, 201, booked.body);
  const row = await clinic.pool.query(
    `SELECT id, patient_id AS "patientId" FROM appointments WHERE key = $1`,
    [booked.json().key],
  );
  return row.rows[0] as { id: number; patientId: number };
}
const bill = (id: number, action = "", body?: object, method: "GET" | "POST" | "PUT" = "POST") =>
  send(clinic, desk, body ? method : "GET", `/api/appointments/${id}/bill${action}`, body);
const pay = (id: number, amountCents: number, method = "cash") =>
  bill(id, "/payments", { amountCents, method });
async function finish(...ids: number[]) {
  clinic.clock.now = new Date("2027-03-02T18:00:00Z");
  for (const id of ids) {
    const url = `/api/appointments/${id}/outcome`;
    const done = await send(clinic, desk, "POST", url, { outcome: "completed" });
    assert.equal(done.statusCode, 200, done.body);
  }
}
const ledger = async () =>
  (await send(clinic, admin, "GET", "/api/admin/ledger?from=2027-03-01&to=2027-03-02")).json();

async function sellFive(patientId: number) {
  const offer = await send(clinic, admin, "POST", "/api/admin/packages", {
    name: `Five massages ${patientId}`,
    serviceId: massage,
    visits: 2,
    priceCents: 60_000,
    validDays: 90,
    active: true,
  });
  assert.equal(offer.statusCode, 201, offer.body);
  const sold = await send(clinic, desk, "POST", `/api/admin/patients/${patientId}/packages`, {
    packageId: offer.json().id,
    method: "card",
  });
  assert.equal(sold.statusCode, 201, sold.body);
  return sold.json().id as number;
}

test("a visit is paid in parts, never more than it costs", async () => {
  const { id } = await visit();
  assert.equal((await pay(id, 15_000)).json().dueCents, 25_000);
  assert.equal((await pay(id, 30_000)).json().code, "too_much");
  const paid = (await pay(id, 25_000, "card")).json();
  assert.deepEqual([paid.paidCents, paid.dueCents], [40_000, 0]);
});

test("two payments at the same moment cannot pay twice", async () => {
  const { id } = await visit();
  const answers = await Promise.all([pay(id, 40_000), pay(id, 40_000)]);
  assert.deepEqual(answers.map((a) => a.statusCode).sort(), [200, 409]);
});

test("a discount lowers what is left, but not under what was paid", async () => {
  const { id } = await visit();
  const discount = (discountCents: number) => bill(id, "/discount", { discountCents }, "PUT");
  assert.equal((await discount(10_000)).json().dueCents, 30_000);
  await pay(id, 30_000);
  assert.equal((await discount(20_000)).json().code, "too_much");
});

test("money can be given back, but not more than came in", async () => {
  const { id } = await visit();
  await pay(id, 40_000);
  const refund = (amountCents: number) => bill(id, "/refunds", { amountCents, method: "cash" });
  assert.equal((await refund(50_000)).json().code, "too_much");
  assert.equal((await refund(10_000)).json().paidCents, 30_000);
  const report = await ledger();
  assert.deepEqual([report.incomeCents, report.expenseCents], [40_000, 10_000]);
});

test("a package pays for visits until it is used up", async () => {
  const first = await visit("Ana", 0);
  const second = await visit("Ana", 1);
  const third = await visit("Ana", 2);
  const patientPackageId = await sellFive(first.patientId);
  const use = (id: number) => bill(id, "/package", { patientPackageId }, "PUT");

  // The last place goes to only one of two visits.
  assert.equal((await use(first.id)).json().dueCents, 0);
  const answers = await Promise.all([use(second.id), use(third.id)]);
  assert.deepEqual(answers.map((a) => a.statusCode).sort(), [200, 409]);

  // A cancelled visit gives its place back.
  await send(clinic, desk, "POST", `/api/appointments/${first.id}/cancel`);
  const left = answers[0]!.statusCode === 200 ? third.id : second.id;
  assert.equal((await use(left)).statusCode, 200);
});

test("a package belongs to one patient and ends on a day", async () => {
  const ana = await visit("Ana", 0);
  const radu = await visit("Radu", 1);
  const patientPackageId = await sellFive(ana.patientId);
  const use = (id: number) => bill(id, "/package", { patientPackageId }, "PUT");
  assert.equal((await use(radu.id)).json().code, "package_unusable");
  clinic.clock.now = new Date("2027-08-01T09:00:00Z");
  assert.equal((await use(ana.id)).json().code, "package_unusable");
});

test("salaries: a share of each visit, paid once", async () => {
  const visits = [await visit("Ana", 0), await visit("Ana", 1), await visit("Ana", 2)];
  const [first, second, third] = visits.map((v) => v.id) as [number, number, number];
  const patientPackageId = await sellFive(visits[0]!.patientId);
  await bill(first, "/package", { patientPackageId }, "PUT"); // Worth 300 lei.
  await bill(second, "/discount", { discountCents: 10_000 }, "PUT"); // Also 300 lei.
  await finish(first, second);

  const url = `/api/admin/payroll/${ion}`;
  await send(clinic, admin, "PUT", url, { percent: 40, fixedCents: 1_000 });
  const read = async () =>
    (await send(clinic, admin, "GET", "/api/admin/payroll?until=2027-03-02")).json()[0];
  const row = await read();
  assert.deepEqual([row.visits, row.valueCents, row.earnedCents], [2, 60_000, 26_000]);

  const paySalary = () =>
    send(clinic, admin, "POST", `${url}/pay`, { until: "2027-03-02", method: "cash" });
  const answers = await Promise.all([paySalary(), paySalary()]);
  assert.deepEqual(answers.map((a) => a.statusCode).sort(), [200, 409]);
  assert.equal((await read()).visits, 0);

  // What was paid for cannot quietly become "did not come".
  const outcome = `/api/appointments/${first}/outcome`;
  const changed = await send(clinic, desk, "POST", outcome, { outcome: "no_show" });
  assert.equal(changed.json().code, "salary_paid");

  await finish(third);
  assert.equal((await read()).visits, 1);
  const salary = (await ledger()).entries.find(
    (e: { category: string }) => e.category === "salary",
  );
  await send(clinic, admin, "POST", `/api/admin/ledger/${salary.id}/void`);
  assert.equal((await read()).visits, 3);
});

test("a crossed out entry stays visible, but does not count", async () => {
  const rent = { kind: "expense", category: "rent", method: "transfer", amountCents: 500_000 };
  const added = await send(clinic, admin, "POST", "/api/admin/ledger", { ...rent, note: "March" });
  assert.equal((await ledger()).expenseCents, 500_000);
  const url = `/api/admin/ledger/${added.json().id}/void`;
  assert.equal((await send(clinic, admin, "POST", url)).statusCode, 204);
  assert.equal((await send(clinic, admin, "POST", url)).statusCode, 404);
  const report = await ledger();
  assert.deepEqual([report.expenseCents, report.entries.length], [0, 1]);
  assert.equal(report.entries[0].voided, true);
});

test("a sold package can be taken back only before it is used", async () => {
  const { id, patientId } = await visit();
  const patientPackageId = await sellFive(patientId);
  await bill(id, "/package", { patientPackageId }, "PUT");
  const url = `/api/admin/ledger/${(await ledger()).entries[0].id}/void`;
  assert.equal((await send(clinic, admin, "POST", url)).json().code, "package_used");
  await bill(id, "/package", { patientPackageId: null }, "PUT");
  assert.equal((await send(clinic, admin, "POST", url)).statusCode, 204);
  const card = await send(clinic, desk, "GET", `/api/admin/patients/${patientId}`);
  assert.deepEqual(card.json().packages, []);
});

test("the reception works with bills, but does not see the accounts", async () => {
  const { id } = await visit();
  assert.equal((await bill(id)).statusCode, 200);
  for (const url of ["ledger?from=2027-03-01&to=2027-03-02", "payroll?until=2027-03-02"]) {
    assert.equal((await send(clinic, desk, "GET", `/api/admin/${url}`)).statusCode, 403);
  }
});
