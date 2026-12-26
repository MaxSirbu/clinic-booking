import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import {
  addService,
  addSpecialist,
  addUser,
  type Clinic,
  MONDAY_8AM,
  openClinic,
  signInAs,
} from "./support/clinic.ts";

let clinic: Clinic;
let massage: number;
let ion: number;
let maria: number;
let ana: number;
let mihai: number;
let reception: number;

/** Tuesday at the given UTC time; 08:00 UTC is 10:00 in Chisinau. */
const tuesday = (time: string) => `2027-03-02T${time}:00.000Z`;

before(async () => {
  clinic = await openClinic();
  massage = await addService(clinic, { name: "Massage", minutes: 60, price: 40_000 });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  maria = await addSpecialist(clinic, { name: "Maria", serviceIds: [massage] });
  ana = await addUser(clinic, "Ana");
  mihai = await addUser(clinic, "Mihai");
  reception = await addUser(clinic, "Reception", "admin");
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("DELETE FROM appointments");
});
after(() => clinic.close());

async function book(userId: number, startsAt: string, extra = {}) {
  return clinic.app.inject({
    method: "POST",
    url: "/api/appointments",
    headers: await signInAs(clinic, userId),
    payload: { serviceId: massage, specialistId: ion, startsAt, ...extra },
  });
}

test("books a free time and works out when it ends", async () => {
  const response = await book(ana, tuesday("08:00"));
  assert.equal(response.statusCode, 201, response.body);
  const appointment = response.json();
  assert.equal(appointment.endsAt, tuesday("09:00"));
  assert.equal(appointment.status, "confirmed");
  assert.equal(appointment.priceCents, 40_000);
  assert.equal("specialistUserId" in appointment, false);
});

test("a booked time disappears from the free times", async () => {
  await book(ana, tuesday("08:00"));
  const response = await clinic.app.inject(
    `/api/availability?serviceId=${massage}&specialistId=${ion}&from=2027-03-02&days=1`,
  );
  const times = response.json().starts.map((t: string) => t.slice(11, 16));
  assert.equal(times.includes("07:00"), true);
  assert.equal(times.includes("07:30"), false);
  assert.equal(times.includes("08:30"), false);
  assert.equal(times.includes("09:00"), true);
});

test("refuses an overlapping appointment with the same specialist", async () => {
  await book(ana, tuesday("08:00"));
  const second = await book(mihai, tuesday("08:30"));
  assert.equal(second.statusCode, 409);
  assert.equal(second.json().code, "slot_taken");
});

test("accepts the next appointment right after, and the same time with someone else", async () => {
  await book(ana, tuesday("08:00"));
  assert.equal((await book(mihai, tuesday("09:00"))).statusCode, 201);
  assert.equal((await book(mihai, tuesday("08:00"), { specialistId: maria })).statusCode, 201);
});

test("a patient cannot be with two specialists at once", async () => {
  await book(ana, tuesday("08:00"));
  const second = await book(ana, tuesday("08:30"), { specialistId: maria });
  assert.equal(second.json().code, "patient_busy");
});

test("when 10 patients want the same time at once, exactly one gets it", async () => {
  const patients = await Promise.all(
    Array.from({ length: 10 }, (_, i) => addUser(clinic, `Pacient${i}`)),
  );
  const responses = await Promise.all(patients.map((id) => book(id, tuesday("12:00"))));
  const statuses = responses.map((r) => r.statusCode).sort();
  assert.deepEqual(statuses, [201, ...Array(9).fill(409)]);
});

test("the database refuses a double booking even without the application", async () => {
  const insert = (patient: number, from: string, to: string) =>
    clinic.pool.query(
      `INSERT INTO appointments (patient_id, specialist_id, service_id, starts_at, ends_at,
                                 price_cents, deposit_cents, created_at)
       VALUES ($1, $2, $3, $4, $5, 0, 0, now())`,
      [patient, ion, massage, from, to],
    );
  await insert(ana, tuesday("08:00"), tuesday("09:00"));
  await assert.rejects(insert(mihai, tuesday("08:59"), tuesday("09:59")), /specialist_is_free/);
});

test("refuses times outside the offered ones", async () => {
  assert.equal((await book(ana, tuesday("03:00"))).statusCode, 409); // at night
  assert.equal((await book(ana, tuesday("08:10"))).statusCode, 409); // between two slots
  assert.equal((await book(ana, "2027-02-23T08:00:00Z")).statusCode, 409); // in the past
});

test("needs an account", async () => {
  const response = await clinic.app.inject({
    method: "POST",
    url: "/api/appointments",
    payload: { serviceId: massage, specialistId: ion, startsAt: tuesday("08:00") },
  });
  assert.equal(response.statusCode, 401);
});

test("a patient always books for themselves, even when asking otherwise", async () => {
  const response = await book(ana, tuesday("08:00"), { patientId: mihai });
  assert.equal(response.json().patientName, "Ana");
});

test("the reception books for a patient", async () => {
  assert.equal((await book(reception, tuesday("08:00"))).statusCode, 400);
  const response = await book(reception, tuesday("08:00"), { patientId: mihai });
  assert.equal(response.json().patientName, "Mihai");
});

test("a patient cannot see someone else's appointment, not even that it exists", async () => {
  const { id } = (await book(ana, tuesday("08:00"))).json();
  const look = async (userId: number, appointment: number) =>
    clinic.app.inject({
      url: `/api/appointments/${appointment}`,
      headers: await signInAs(clinic, userId),
    });
  assert.equal((await look(ana, id)).statusCode, 200);
  const foreign = await look(mihai, id);
  const missing = await look(mihai, 999_999);
  assert.equal(foreign.statusCode, 404);
  assert.equal(foreign.body, missing.body);
});
