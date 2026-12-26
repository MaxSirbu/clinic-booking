import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { runJobs } from "../src/jobs.ts";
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
let massage: number;
let ion: number;
let admin: number;

before(async () => {
  clinic = await openClinic();
  massage = await addService(clinic, { name: "Massage" });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  admin = await addUser(clinic, "Reception", "admin");
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  clinic.mailbox.broken = false;
  clinic.mailbox.received = [];
  await clinic.pool.query("DELETE FROM appointments");
  await clinic.pool.query("DELETE FROM emails");
});
after(() => clinic.close());

const tryToBook = (startsAt: string) =>
  bookOnline(clinic, "Ana", { serviceId: massage, specialistId: ion, startsAt });
async function book(startsAt = "2027-03-03T08:00:00Z") {
  const response = await tryToBook(startsAt);
  assert.equal(response.statusCode, 201, response.body);
  const { key } = response.json();
  const found = await clinic.pool.query("SELECT id FROM appointments WHERE key = $1", [key]);
  return { key, id: found.rows[0].id };
}
const post = (url: string, payload?: object) => clinic.app.inject({ method: "POST", url, payload });
const jobsAt = async (time: string) => {
  clinic.clock.now = new Date(time);
  await runJobs(clinic.ctx);
};
const subjects = () => clinic.mailbox.received.map((email) => email.subject);

test("confirms a booking in local time, with a link and without naming the service", async () => {
  const { key } = await book();
  await runJobs(clinic.ctx);
  const [email] = clinic.mailbox.received;
  assert.equal(email?.to, "ana@example.com");
  assert.match(email.body, /on Wednesday,? 3 March 2027 at 10:00, with Ion\./);
  assert.doesNotMatch(email.subject + email.body, /Massage/);
  assert.ok(email.body.includes(`/appointment/${key}`));
});

test("tells the patient when the clinic cancels", async () => {
  const { id } = await book();
  await send(clinic, admin, "POST", `/api/appointments/${id}/cancel`);
  await runJobs(clinic.ctx);
  assert.match(clinic.mailbox.received[1]!.body, /The clinic cancelled/);
});

test("a refused booking sends nothing", async () => {
  await book();
  await tryToBook("2027-03-03T08:00:00Z");
  await runJobs(clinic.ctx);
  assert.equal(clinic.mailbox.received.length, 1);
});

test("reminds the patient once, a day before", async () => {
  await book();
  await jobsAt("2027-03-02T07:00:00Z");
  assert.deepEqual(subjects(), ["Appointment confirmed"]);
  await jobsAt("2027-03-02T08:30:00Z");
  await jobsAt("2027-03-02T09:00:00Z");
  assert.deepEqual(subjects(), ["Appointment confirmed", "See you soon"]);
});

test("does not remind about cancelled or last-minute appointments", async () => {
  const { key } = await book();
  await post(`/api/bookings/${key}/cancel`);
  await book("2027-03-01T12:00:00Z"); // in six hours
  await jobsAt("2027-03-01T08:00:00Z");
  await jobsAt("2027-03-02T09:00:00Z");
  assert.equal(subjects().includes("See you soon"), false);
});

test("a broken mail server delays the email but keeps the booking", async () => {
  clinic.mailbox.broken = true;
  const { key } = await book();
  await runJobs(clinic.ctx);
  assert.equal(clinic.mailbox.received.length, 0);
  assert.equal((await clinic.app.inject(`/api/bookings/${key}`)).statusCode, 200);

  clinic.mailbox.broken = false;
  await jobsAt("2027-03-01T06:00:30Z"); // too early for the next try
  assert.equal(clinic.mailbox.received.length, 0);
  await jobsAt("2027-03-01T06:01:00Z");
  assert.equal(clinic.mailbox.received.length, 1);
});

test("gives up after 6 tries, until the reception asks for one more", async () => {
  clinic.mailbox.broken = true;
  await book();
  for (let hour = 7; hour < 13; hour++) {
    await jobsAt(`2027-03-01T${String(hour).padStart(2, "0")}:00:00Z`);
  }
  const list = (await send(clinic, admin, "GET", "/api/admin/emails")).json();
  assert.equal(list.emails[0].status, "failed");
  assert.equal(list.emails[0].lastError, "mail server is down");
  assert.equal("body" in list.emails[0], false);

  clinic.mailbox.broken = false;
  await send(clinic, admin, "POST", `/api/admin/emails/${list.emails[0].id}/retry`);
  await runJobs(clinic.ctx);
  assert.deepEqual(subjects(), ["Appointment confirmed"]);
});

test("two servers working at once never send the same email twice", async () => {
  await book();
  await book("2027-03-03T11:00:00Z");
  await Promise.all([runJobs(clinic.ctx), runJobs(clinic.ctx), runJobs(clinic.ctx)]);
  assert.equal(clinic.mailbox.received.length, 2);
});

test("sends the lost links again, and only to the email they belong to", async () => {
  const first = await book();
  const second = await book("2027-03-04T08:00:00Z");
  await post(`/api/bookings/${second.key}/cancel`);
  await runJobs(clinic.ctx);
  clinic.mailbox.received = [];

  const known = await post("/api/bookings/find", { email: "ANA@example.com" });
  const unknown = await post("/api/bookings/find", { email: "mihai@example.com" });
  assert.deepEqual([known.statusCode, known.body], [unknown.statusCode, unknown.body]);
  await runJobs(clinic.ctx);
  const [email, ...others] = clinic.mailbox.received;
  assert.equal(others.length, 0);
  assert.equal(email?.to, "ana@example.com");
  assert.ok(email.body.includes(first.key));
  assert.equal(email.body.includes(second.key), false);
});

test("a patient without an email gets none, and nothing fails", async () => {
  const added = await send(clinic, admin, "POST", "/api/admin/patients", {
    firstName: "Mihai",
    lastName: "Lungu",
    email: null,
    phone: "060000001",
  });
  const booked = await send(clinic, admin, "POST", "/api/appointments", {
    serviceId: massage,
    specialistId: ion,
    startsAt: "2027-03-03T08:00:00Z",
    patientId: added.json().id,
  });
  assert.equal(booked.statusCode, 201, booked.body);
  await jobsAt("2027-03-02T09:00:00Z");
  assert.equal(clinic.mailbox.received.length, 0);
});
