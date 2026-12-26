import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { writeCsv } from "../src/csv.ts";
import {
  addService,
  addSpecialist,
  addUser,
  bookOnline,
  type Clinic,
  MONDAY_8AM,
  openClinic,
  send,
  userOfSpecialist,
} from "./support/clinic.ts";

let clinic: Clinic;
let admin: number;
let desk: number;
let massage: number;
let ion: number;
let elena: number;

before(async () => {
  clinic = await openClinic();
  admin = await addUser(clinic, "Owner");
  desk = await addUser(clinic, "Vera", "reception");
  massage = await addService(clinic, { name: "Massage", minutes: 60 });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  elena = await addSpecialist(clinic, { name: "Elena", serviceIds: [massage] });
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("TRUNCATE patients, appointments, emails CASCADE");
});
after(() => clinic.close());

/** Books a visit on Tuesday at 09:00 and returns its id, its key and the patient's id. */
async function visit(name: string, specialistId = ion) {
  const startsAt = "2027-03-02T07:00:00.000Z";
  const booked = await bookOnline(clinic, name, { serviceId: massage, specialistId, startsAt });
  const { key } = booked.json();
  const row = await clinic.pool.query(
    `SELECT id, patient_id AS "patientId" FROM appointments WHERE key = $1`,
    [key],
  );
  return { key: key as string, ...(row.rows[0] as { id: number; patientId: number }) };
}
const finish = (id: number, outcome: string) => {
  clinic.clock.now = new Date("2027-03-02T09:00:00Z");
  return send(clinic, desk, "POST", `/api/appointments/${id}/outcome`, { outcome });
};
const card = (id: number) => send(clinic, desk, "GET", `/api/admin/patients/${id}`);

test("the list counts visits and no-shows", async () => {
  const ana = await visit("Ana");
  const radu = await visit("Radu", elena);
  await finish(ana.id, "completed");
  await finish(radu.id, "no_show");
  const list = (await send(clinic, desk, "GET", "/api/admin/patients")).json();
  assert.equal(list.total, 2);
  assert.deepEqual(
    list.patients.map((p: { name: string; visits: number; noShows: number }) => [
      p.name,
      p.visits,
      p.noShows,
    ]),
    [
      ["Ana Rusu", 1, 0],
      ["Radu Rusu", 0, 1],
    ],
  );
});

test("the card keeps notes and tags, and the list can be filtered by tag", async () => {
  const ana = await visit("Ana");
  await visit("Radu", elena);
  const saved = await send(clinic, desk, "PUT", `/api/admin/patients/${ana.patientId}`, {
    firstName: "Ana",
    lastName: "Rusu",
    email: "ana@example.com",
    phone: "060000001",
    notes: "Allergic to latex",
    tags: ["regular", " regular ", "knee"],
  });
  assert.equal(saved.statusCode, 204, saved.body);
  const found = (await card(ana.patientId)).json();
  assert.deepEqual([found.notes, found.tags], ["Allergic to latex", ["knee", "regular"]]);
  assert.equal(found.appointments.length, 1);

  const list = (await send(clinic, desk, "GET", "/api/admin/patients?tag=knee")).json();
  assert.deepEqual([list.total, list.tags], [1, ["knee", "regular"]]);
});

test("a new email cannot turn one patient into another", async () => {
  const ana = await visit("Ana");
  const added = await send(clinic, desk, "POST", "/api/admin/patients", {
    firstName: "ana",
    lastName: "RUSU",
    email: "ANA@example.com",
    phone: "060000001",
  });
  assert.equal(added.json().code, "patient_exists");
  assert.equal((await card(ana.patientId)).statusCode, 200);
});

test("the patient reads the recommendations, and the next specialist does too", async () => {
  const first = await visit("Ana");
  await finish(first.id, "completed");
  const ionUser = await userOfSpecialist(clinic, ion);
  const url = `/api/appointments/${first.id}/recommendations`;
  await send(clinic, ionUser, "PUT", url, { text: "Stretch every morning." });
  const seen = await send(clinic, null, "GET", `/api/bookings/${first.key}`);
  assert.equal(seen.json().recommendations, "Stretch every morning.");
  assert.equal("notes" in seen.json(), false);

  const elenaUser = await userOfSpecialist(clinic, elena);
  assert.equal((await send(clinic, elenaUser, "PUT", url, { text: "x" })).statusCode, 404);
  const next = await bookOnline(clinic, "Ana", {
    serviceId: massage,
    specialistId: elena,
    startsAt: "2027-03-04T07:00:00.000Z",
  });
  const row = await clinic.pool.query("SELECT id FROM appointments WHERE key = $1", [
    next.json().key,
  ]);
  const history = await send(
    clinic,
    elenaUser,
    "GET",
    `/api/appointments/${row.rows[0].id}/patient`,
  );
  assert.deepEqual(
    history.json().visits.map((v: { recommendations: string }) => v.recommendations),
    ["Stretch every morning."],
  );
});

test("an erased patient leaves nothing behind but nameless visits", async () => {
  const ana = await visit("Ana");
  const erase = () => send(clinic, admin, "POST", `/api/admin/patients/${ana.patientId}/erase`);
  assert.equal((await erase()).json().code, "has_appointments");

  await finish(ana.id, "completed");
  assert.equal((await erase()).statusCode, 204);
  assert.equal((await card(ana.patientId)).statusCode, 404);
  assert.equal((await send(clinic, null, "GET", `/api/bookings/${ana.key}`)).statusCode, 404);
  const everything = await clinic.pool.query(
    `SELECT row_to_json(p)::text AS text FROM patients p
     UNION ALL SELECT row_to_json(a)::text FROM appointments a
     UNION ALL SELECT row_to_json(e)::text FROM emails e`,
  );
  assert.equal(everything.rowCount, 2);
  assert.doesNotMatch(JSON.stringify(everything.rows), /Ana|Rusu|ana@example|060/);
});

test("only the administrator can take the whole list out or erase someone", async () => {
  const ana = await visit("Ana");
  const erase = `/api/admin/patients/${ana.patientId}/erase`;
  assert.equal((await send(clinic, desk, "POST", erase)).statusCode, 403);
  assert.equal((await send(clinic, desk, "GET", "/api/admin/patients.csv")).statusCode, 403);
  const file = await send(clinic, admin, "GET", "/api/admin/patients.csv");
  assert.match(file.body, /Ana Rusu,ana@example.com,060 000 000,,0,0,\r\n/);
});

test("a CSV file cannot carry a formula", () => {
  assert.equal(
    writeCsv([["=1+1", "+373 60 000 000", 'say "hi"', null, 5]]),
    `\uFEFF'=1+1,+373 60 000 000,"say ""hi""",,5\r\n`,
  );
});
