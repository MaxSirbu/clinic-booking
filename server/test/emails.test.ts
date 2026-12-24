import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { runJobs } from "../src/jobs.ts";
import {
  addService,
  addSpecialist,
  addUser,
  type Clinic,
  MONDAY_8AM,
  openClinic,
  send,
} from "./support/clinic.ts";

let clinic: Clinic;
let massage: number;
let ion: number;
let ana: number;
let admin: number;

before(async () => {
  clinic = await openClinic();
  massage = await addService(clinic, { name: "Masaj" });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  ana = await addUser(clinic, "Ana");
  admin = await addUser(clinic, "Receptie", "admin");
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  clinic.mailbox.broken = false;
  clinic.mailbox.received = [];
  await clinic.pool.query("DELETE FROM appointments");
  await clinic.pool.query("DELETE FROM emails");
});
after(() => clinic.close());

async function book(startsAt = "2027-03-03T08:00:00Z"): Promise<number> {
  const body = { serviceId: massage, specialistId: ion, startsAt };
  const response = await send(clinic, ana, "POST", "/api/appointments", body);
  assert.equal(response.statusCode, 201, response.body);
  return response.json().id;
}
const jobsAt = async (time: string) => {
  clinic.clock.now = new Date(time);
  await runJobs(clinic.ctx);
};
const subjects = () => clinic.mailbox.received.map((email) => email.subject);

test("confirms a booking in local time, without naming the service", async () => {
  await book();
  await runJobs(clinic.ctx);
  const [email] = clinic.mailbox.received;
  assert.equal(email?.to, "ana@example.com");
  assert.match(email.body, /miercuri, 3 martie 2027, ora 10:00, la Ion/);
  assert.doesNotMatch(email.subject + email.body, /Masaj/);
});

test("tells the patient when the clinic cancels", async () => {
  const id = await book();
  await send(clinic, admin, "POST", `/api/appointments/${id}/cancel`);
  await runJobs(clinic.ctx);
  assert.match(clinic.mailbox.received[1]!.body, /Clinica a anulat/);
});

test("a refused booking sends nothing", async () => {
  await book();
  await send(clinic, ana, "POST", "/api/appointments", {
    serviceId: massage,
    specialistId: ion,
    startsAt: "2027-03-03T08:00:00Z",
  });
  await runJobs(clinic.ctx);
  assert.equal(clinic.mailbox.received.length, 1);
});

test("reminds the patient once, a day before", async () => {
  await book();
  await jobsAt("2027-03-02T07:00:00Z");
  assert.deepEqual(subjects(), ["Programare confirmată"]);
  await jobsAt("2027-03-02T08:30:00Z");
  await jobsAt("2027-03-02T09:00:00Z");
  assert.deepEqual(subjects(), ["Programare confirmată", "Vă așteptăm în curând"]);
});

test("does not remind about cancelled or last-minute appointments", async () => {
  const id = await book();
  await send(clinic, ana, "POST", `/api/appointments/${id}/cancel`);
  await book("2027-03-01T12:00:00Z"); // in six hours
  await jobsAt("2027-03-01T08:00:00Z");
  await jobsAt("2027-03-02T09:00:00Z");
  assert.equal(subjects().includes("Vă așteptăm în curând"), false);
});

test("a broken mail server delays the email but keeps the booking", async () => {
  clinic.mailbox.broken = true;
  const id = await book();
  await runJobs(clinic.ctx);
  assert.equal(clinic.mailbox.received.length, 0);
  assert.equal((await send(clinic, ana, "GET", `/api/appointments/${id}`)).statusCode, 200);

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
  assert.deepEqual(subjects(), ["Programare confirmată"]);
});

test("two servers working at once never send the same email twice", async () => {
  await book();
  await book("2027-03-03T11:00:00Z");
  await Promise.all([runJobs(clinic.ctx), runJobs(clinic.ctx), runJobs(clinic.ctx)]);
  assert.equal(clinic.mailbox.received.length, 2);
});
