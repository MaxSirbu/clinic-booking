import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import {
  addPatient,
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
let desk: number;
let massage: number;
let ion: number;
let elena: number;

before(async () => {
  clinic = await openClinic();
  desk = await addUser(clinic, "Vera", "reception");
  massage = await addService(clinic, { name: "Massage", minutes: 60 });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  elena = await addSpecialist(clinic, { name: "Elena", serviceIds: [massage] });
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("TRUNCATE appointments, emails CASCADE");
});
after(() => clinic.close());

const WEDNESDAY_9AM = "2027-03-03T07:00:00.000Z";
const WEDNESDAY_930AM = "2027-03-03T07:30:00.000Z";
const WEDNESDAY_10AM = "2027-03-03T08:00:00.000Z";

async function book(name: string, startsAt = WEDNESDAY_9AM, specialistId = ion) {
  const response = await bookOnline(clinic, name, { serviceId: massage, specialistId, startsAt });
  assert.equal(response.statusCode, 201, response.body);
  return response.json().key as string;
}
const moveAsPatient = (key: string, startsAt: string, specialistId = ion) =>
  send(clinic, null, "POST", `/api/bookings/${key}/move`, { startsAt, specialistId });
const idOf = async (key: string): Promise<number> =>
  (await clinic.pool.query("SELECT id FROM appointments WHERE key = $1", [key])).rows[0].id;
const lastEmail = async () =>
  (await clinic.pool.query("SELECT kind, body FROM emails ORDER BY id DESC LIMIT 1")).rows[0];

test("a patient moves the appointment, even over its own old time", async () => {
  const key = await book("Ana");
  const times = await send(
    clinic,
    null,
    "GET",
    `/api/bookings/${key}/availability?from=2027-03-03&days=1&specialistId=${ion}`,
  );
  // 09:30 touches the old time, which will be free by then.
  assert.equal(times.json().times[1].startsAt, WEDNESDAY_930AM);

  const moved = await moveAsPatient(key, WEDNESDAY_930AM);
  assert.equal(moved.statusCode, 200, moved.body);
  assert.equal(moved.json().startsAt, WEDNESDAY_930AM);
  assert.equal(moved.json().endsAt, "2027-03-03T08:30:00.000Z");
  const email = await lastEmail();
  assert.equal(email.kind, "booking_moved");
  assert.match(email.body, /09:00.*09:30/s);
});

test("the old time is free again, and a taken one is refused", async () => {
  const key = await book("Ana");
  await book("Ion", WEDNESDAY_10AM);
  assert.equal((await moveAsPatient(key, WEDNESDAY_10AM)).json().code, "slot_taken");
  assert.equal((await moveAsPatient(key, WEDNESDAY_10AM, elena)).statusCode, 200);
  await book("Maria", WEDNESDAY_9AM);
});

test("in the last 24 hours only the clinic can move it", async () => {
  const key = await book("Ana");
  clinic.clock.now = new Date("2027-03-02T08:00:00Z");
  assert.equal((await moveAsPatient(key, WEDNESDAY_10AM)).json().code, "too_late_to_move");

  const target = { startsAt: WEDNESDAY_10AM, specialistId: ion };
  const url = `/api/appointments/${await idOf(key)}/move`;
  assert.equal((await send(clinic, desk, "POST", url, target)).statusCode, 200);
  clinic.clock.now = new Date("2027-03-03T08:30:00Z");
  assert.equal((await send(clinic, desk, "POST", url, target)).json().code, "cannot_move");
});

test("a moved appointment gets a new reminder", async () => {
  const key = await book("Ana");
  await clinic.pool.query("UPDATE emails SET once_key = $1", [`reminder:${await idOf(key)}`]);
  await moveAsPatient(key, WEDNESDAY_10AM);
  const left = await clinic.pool.query("SELECT 1 FROM emails WHERE once_key IS NOT NULL");
  assert.equal(left.rowCount, 0);
});

test("the history says who did what", async () => {
  const key = await book("Ana");
  await moveAsPatient(key, WEDNESDAY_10AM, elena);
  const id = await idOf(key);
  await send(clinic, desk, "POST", `/api/appointments/${id}/cancel`);

  const changes = (await send(clinic, desk, "GET", `/api/appointments/${id}/changes`)).json();
  assert.deepEqual(
    changes.map((c: { kind: string; actor: string; userName: string | null }) => [
      c.kind,
      c.actor,
      c.userName,
    ]),
    [
      ["booked", "patient", null],
      ["moved", "patient", null],
      ["cancelled", "staff", "Vera"],
    ],
  );
  assert.deepEqual([changes[1].oldStartsAt, changes[1].oldSpecialistName], [WEDNESDAY_9AM, "Ion"]);
  // Ion no longer has this appointment, so he cannot read about it.
  const ionUser = await userOfSpecialist(clinic, ion);
  const other = await send(clinic, ionUser, "GET", `/api/appointments/${id}/changes`);
  assert.equal(other.statusCode, 404);
});

test("moving and booking at the same moment never put two people in one place", async () => {
  const keys = await Promise.all([
    book("Ana", WEDNESDAY_9AM, ion),
    book("Maria", WEDNESDAY_9AM, elena),
  ]);
  const target = "2027-03-03T11:00:00.000Z";
  const answers = await Promise.all([
    ...keys.map((key) => moveAsPatient(key, target, ion)),
    bookOnline(clinic, "Radu", { serviceId: massage, specialistId: ion, startsAt: target }),
  ]);
  assert.equal(answers.filter((a) => a.statusCode < 300).length, 1);
  assert.equal(answers.filter((a) => a.statusCode === 409).length, 2);
});

test("a series keeps the local time when the clocks change, and skips busy days", async () => {
  const patientId = await addPatient(clinic, "Olga");
  await book("Ana", "2027-03-24T08:00:00.000Z"); // Busy in the third week.
  const response = await send(clinic, desk, "POST", "/api/appointments/series", {
    serviceId: massage,
    specialistId: ion,
    startsAt: "2027-03-10T08:00:00.000Z",
    patientId,
    everyWeeks: 1,
    times: 4,
  });
  assert.equal(response.statusCode, 201, response.body);
  const { booked, skipped } = response.json();
  assert.deepEqual(
    booked.map((a: { startsAt: string }) => a.startsAt),
    ["2027-03-10T08:00:00.000Z", "2027-03-17T08:00:00.000Z", "2027-03-31T07:00:00.000Z"],
  );
  assert.deepEqual(skipped, ["2027-03-24T08:00:00.000Z"]);
  const emails = await clinic.pool.query("SELECT body FROM emails WHERE to_address LIKE 'olga%'");
  assert.equal(emails.rowCount, 1);
  assert.equal(emails.rows[0].body.match(/\/appointment\//g).length, 3);
});
