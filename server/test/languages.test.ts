import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { loadConfig } from "../src/config.ts";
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

before(async () => {
  clinic = await openClinic({ config: loadConfig({ CLINIC_LANGUAGE: "ro" }) });
  massage = await addService(clinic, { name: "Masaj" });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  clinic.mailbox.received = [];
  await clinic.pool.query("DELETE FROM appointments");
  await clinic.pool.query("DELETE FROM emails");
  await clinic.pool.query("DELETE FROM users WHERE role = 'patient'");
});
after(() => clinic.close());

const PASSWORD = "a password that is long enough";
const ask = (path: string, payload: object, language?: string) =>
  clinic.app.inject({
    method: "POST",
    url: `/api/auth/${path}`,
    payload,
    headers: language ? { "accept-language": language } : {},
  });
const register = async (language: string): Promise<number> =>
  (
    await ask(
      "register",
      { email: "ana@example.com", password: PASSWORD, fullName: "Ana" },
      language,
    )
  ).json().id;
const book = (patient: number) =>
  send(clinic, patient, "POST", "/api/appointments", {
    serviceId: massage,
    specialistId: ion,
    startsAt: "2027-03-03T08:00:00Z",
  });
const subjects = async () => {
  await runJobs(clinic.ctx);
  return clinic.mailbox.received.map((email) => email.subject);
};

test("errors come in the language of the visitor, or else of the clinic", async () => {
  const wrong = { email: "ana@example.com", password: "guess" };
  const message = async (language?: string) => (await ask("login", wrong, language)).json().message;
  assert.match(await message("en"), /^The email or the password/);
  assert.match(await message("ro-RO,ro;q=0.9"), /^Emailul sau parola/);
  assert.match(await message("ru"), /^Emailul sau parola/);
  assert.match(await message(), /^Emailul sau parola/);
});

test("emails follow the language the patient registered in", async () => {
  await book(await register("en"));
  assert.deepEqual(await subjects(), ["Appointment confirmed"]);
});

test("a reminder follows the language the patient chose later", async () => {
  const ana = await register("en");
  await book(ana);
  const saved = await send(clinic, ana, "PUT", "/api/auth/language", { language: "ro" });
  assert.equal(saved.statusCode, 204);
  clinic.clock.now = new Date("2027-03-02T09:00:00Z");
  assert.deepEqual(await subjects(), ["Appointment confirmed", "Vă așteptăm în curând"]);
  assert.match(clinic.mailbox.received[1]!.body, /miercuri, 3 martie 2027, ora 10:00, la Ion/);
});

test("signing in changes the language too", async () => {
  const ana = await register("en");
  await ask("login", { email: "ana@example.com", password: PASSWORD }, "ro");
  await book(ana);
  assert.deepEqual(await subjects(), ["Programare confirmată"]);
});

test("someone who never chose a language gets the clinic's", async () => {
  await book(await addUser(clinic, "Mihai"));
  assert.deepEqual(await subjects(), ["Programare confirmată"]);
});

test("accepts only the languages it knows", async () => {
  const ana = await register("en");
  const refused = await send(clinic, ana, "PUT", "/api/auth/language", { language: "fr" });
  assert.equal(refused.statusCode, 400);
  const visitor = await send(clinic, null, "PUT", "/api/auth/language", { language: "en" });
  assert.equal(visitor.statusCode, 401);
  assert.throws(() => loadConfig({ CLINIC_LANGUAGE: "fr" }), /CLINIC_LANGUAGE/);
});

test("the English version of a service travels with it", async () => {
  const admin = await addUser(clinic, "Reception", "admin");
  await send(clinic, admin, "PUT", `/api/admin/services/${massage}`, {
    name: "Masaj",
    nameEn: "Massage",
    description: "Pentru spate.",
    descriptionEn: "For your back.",
    durationMinutes: 60,
    priceCents: 30_000,
    depositCents: 0,
    active: true,
  });
  const [service] = (await clinic.app.inject("/api/services")).json();
  assert.deepEqual([service.name, service.nameEn], ["Masaj", "Massage"]);
  const appointment = (await book(await addUser(clinic, "Mihai"))).json();
  assert.equal(appointment.serviceNameEn, "Massage");
  assert.equal("patientLanguage" in appointment, false);
});
