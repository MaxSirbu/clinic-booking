import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import {
  addPatient,
  addService,
  addSpecialist,
  addUser,
  anyAddress,
  bookOnline,
  type Clinic,
  MONDAY_8AM,
  openClinic,
  send,
} from "./support/clinic.ts";

let clinic: Clinic;
let massage: number;
let ion: number;
let maria: number;
let reception: number;

/** Tuesday at the given UTC time; 08:00 UTC is 10:00 in Chisinau. */
const tuesday = (time: string) => `2027-03-02T${time}:00.000Z`;

before(async () => {
  clinic = await openClinic();
  massage = await addService(clinic, { name: "Massage", minutes: 60, price: 40_000 });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  maria = await addSpecialist(clinic, { name: "Maria", serviceIds: [massage] });
  reception = await addUser(clinic, "Reception", "reception");
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("DELETE FROM appointments");
  await clinic.pool.query("DELETE FROM patients");
});
after(() => clinic.close());

const book = (name: string, startsAt: string, extra = {}) =>
  bookOnline(clinic, name, { serviceId: massage, specialistId: ion, startsAt, ...extra });

test("books a free time and works out when it ends", async () => {
  const response = await book("Ana", tuesday("08:00"));
  assert.equal(response.statusCode, 201, response.body);
  const appointment = response.json();
  assert.equal(appointment.endsAt, tuesday("09:00"));
  assert.equal(appointment.status, "confirmed");
  assert.equal(appointment.priceCents, 40_000);
  assert.equal(appointment.patientName, "Ana Rusu");
});

test("a booked time disappears from the free times", async () => {
  await book("Ana", tuesday("08:00"));
  const response = await clinic.app.inject(
    `/api/availability?serviceId=${massage}&specialistId=${ion}&from=2027-03-02&days=1`,
  );
  const times = response
    .json()
    .times.map((time: { startsAt: string }) => time.startsAt.slice(11, 16));
  assert.equal(times.includes("07:00"), true);
  assert.equal(times.includes("07:30"), false);
  assert.equal(times.includes("08:30"), false);
  assert.equal(times.includes("09:00"), true);
});

test("refuses an overlapping appointment with the same specialist", async () => {
  await book("Ana", tuesday("08:00"));
  const second = await book("Mihai", tuesday("08:30"));
  assert.equal(second.statusCode, 409);
  assert.equal(second.json().code, "slot_taken");
});

test("accepts the next appointment right after, and the same time with someone else", async () => {
  await book("Ana", tuesday("08:00"));
  assert.equal((await book("Mihai", tuesday("09:00"))).statusCode, 201);
  assert.equal((await book("Mihai", tuesday("08:00"), { specialistId: maria })).statusCode, 201);
});

test("a patient cannot be with two specialists at once", async () => {
  await book("Ana", tuesday("08:00"));
  const second = await book("Ana", tuesday("08:30"), { specialistId: maria });
  assert.equal(second.json().code, "patient_busy");
  // A stranger could be trying, so the answer does not say that Ana is here at that time.
  assert.doesNotMatch(second.json().message, /already/);
});

test("when 10 patients want the same time at once, exactly one gets it", async () => {
  const names = Array.from({ length: 10 }, (_, i) => `Patient${i}`);
  const responses = await Promise.all(names.map((name) => book(name, tuesday("12:00"))));
  const statuses = responses.map((r) => r.statusCode).sort();
  assert.deepEqual(statuses, [201, ...Array(9).fill(409)]);
});

test("the database refuses a double booking even without the application", async () => {
  const ana = await addPatient(clinic, "Ana");
  const mihai = await addPatient(clinic, "Mihai");
  const insert = (patient: number, from: string, to: string) =>
    clinic.pool.query(
      `INSERT INTO appointments (patient_id, specialist_id, service_id, starts_at, ends_at, busy_until,
                                 price_cents, deposit_cents, created_at)
       VALUES ($1, $2, $3, $4, $5, $5, 0, 0, now())`,
      [patient, ion, massage, from, to],
    );
  await insert(ana, tuesday("08:00"), tuesday("09:00"));
  await assert.rejects(insert(mihai, tuesday("08:59"), tuesday("09:59")), /specialist_is_free/);
});

test("refuses times outside the offered ones", async () => {
  assert.equal((await book("Ana", tuesday("03:00"))).statusCode, 409); // at night
  assert.equal((await book("Ana", tuesday("08:10"))).statusCode, 409); // between two slots
  assert.equal((await book("Ana", "2027-02-23T08:00:00Z")).statusCode, 409); // in the past
});

const details = {
  firstName: "Ana",
  lastName: "Rusu",
  email: "ana@example.com",
  phone: "060000000",
};
const tryWith = (patient: object, extra = {}) =>
  clinic.app.inject({
    method: "POST",
    url: "/api/bookings",
    remoteAddress: anyAddress(),
    payload: {
      serviceId: massage,
      specialistId: ion,
      startsAt: tuesday("08:00"),
      consent: true,
      patient,
      ...extra,
    },
  });

test("needs a name, an email, a phone and the patient's agreement, but no account", async () => {
  for (const missing of ["firstName", "lastName", "email", "phone"]) {
    assert.equal((await tryWith({ ...details, [missing]: undefined })).statusCode, 400, missing);
    assert.equal((await tryWith({ ...details, [missing]: " " })).statusCode, 400, missing);
  }
  assert.equal((await tryWith({ ...details, phone: "call me" })).statusCode, 400);
  assert.equal((await tryWith(details, { consent: false })).statusCode, 400);
  assert.equal((await tryWith(details)).statusCode, 201);
});

test("knows a returning patient by name and email, and keeps the newest phone", async () => {
  await book("Ana", tuesday("08:00"));
  const again = { ...details, firstName: " ana ", email: "ANA@example.com", phone: "069 999 999" };
  assert.equal((await tryWith(again, { startsAt: tuesday("11:00") })).statusCode, 201);
  // Her daughter uses the same email, and is another patient.
  const other = { ...details, firstName: "Sofia" };
  assert.equal((await tryWith(other, { startsAt: tuesday("12:00") })).statusCode, 201);

  const { rows } = await clinic.pool.query("SELECT first_name, phone FROM patients ORDER BY id");
  assert.deepEqual(rows, [
    { first_name: "Ana", phone: "069 999 999" },
    { first_name: "Sofia", phone: "060000000" },
  ]);
});

test("a refused booking leaves no trace of the person", async () => {
  await book("Ana", tuesday("08:00"));
  await book("Mihai", tuesday("08:00"));
  const { rows } = await clinic.pool.query("SELECT first_name FROM patients");
  assert.deepEqual(rows, [{ first_name: "Ana" }]);
});

test("one email cannot fill the agenda", async () => {
  const days = ["08", "09", "10", "11", "12"];
  for (const time of ["07:00", "08:00"]) {
    for (const day of days) {
      assert.equal((await book("Ana", `2027-03-${day}T${time}:00Z`)).statusCode, 201);
    }
  }
  const last = await book("Ana", tuesday("08:00"));
  assert.equal(last.json().code, "too_many");
});

test("the link opens one appointment, and nobody can guess it", async () => {
  const booked = (await book("Ana", tuesday("08:00"), { note: " Knee pain " })).json();
  const look = (key: string) => clinic.app.inject(`/api/bookings/${key}`);
  const seen = (await look(booked.key)).json();
  assert.deepEqual(seen, booked);
  assert.equal(seen.patientNote, "Knee pain");
  for (const secret of ["id", "patientEmail", "patientPhone", "specialistUserId"]) {
    assert.equal(secret in seen, false, secret);
  }
  assert.equal((await look("1")).statusCode, 400);
  assert.equal((await look("00000000-0000-4000-8000-000000000000")).statusCode, 404);
});

test("the patient cancels with the link, once", async () => {
  const { key } = (await book("Ana", tuesday("08:00"))).json();
  const cancel = () => clinic.app.inject({ method: "POST", url: `/api/bookings/${key}/cancel` });
  assert.equal((await cancel()).json().status, "cancelled");
  assert.equal((await cancel()).statusCode, 409);
  assert.equal((await book("Mihai", tuesday("08:00"))).statusCode, 201);
});

test("the reception books for someone who called, even without an email", async () => {
  const mihai = { firstName: "Mihai", lastName: "Lungu", email: null, phone: "060000001" };
  const added = await send(clinic, reception, "POST", "/api/admin/patients", mihai);
  assert.equal(added.statusCode, 201, added.body);
  const booking = { serviceId: massage, specialistId: ion, startsAt: tuesday("08:00") };
  const booked = await send(clinic, reception, "POST", "/api/appointments", {
    ...booking,
    patientId: added.json().id,
  });
  assert.equal(booked.json().patientName, "Mihai Lungu");
  assert.equal(booked.json().source, "reception");
  const visitor = await send(clinic, null, "POST", "/api/appointments", {
    ...booking,
    patientId: added.json().id,
  });
  assert.equal(visitor.statusCode, 401);
});
