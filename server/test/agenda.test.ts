import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import {
  addService,
  addSpecialist,
  addUser,
  type Clinic,
  MONDAY_8AM,
  openClinic,
  send,
  userOfSpecialist,
} from "./support/clinic.ts";

const TUESDAY_10AM = "2027-03-02T08:00:00.000Z";
let clinic: Clinic;
let massage: number;
let ion: number;
let ionUser: number;
let mariaUser: number;
let ana: number;
let mihai: number;
let reception: number;

before(async () => {
  clinic = await openClinic();
  massage = await addService(clinic, { name: "Massage" });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  ionUser = await userOfSpecialist(clinic, ion);
  const maria = await addSpecialist(clinic, { name: "Maria", serviceIds: [massage] });
  mariaUser = await userOfSpecialist(clinic, maria);
  ana = await addUser(clinic, "Ana");
  mihai = await addUser(clinic, "Mihai");
  reception = await addUser(clinic, "Reception", "admin");
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("DELETE FROM appointments");
});
after(() => clinic.close());

async function book(userId = ana, startsAt = TUESDAY_10AM): Promise<number> {
  const body = { serviceId: massage, specialistId: ion, startsAt };
  const response = await send(clinic, userId, "POST", "/api/appointments", body);
  assert.equal(response.statusCode, 201, response.body);
  return response.json().id;
}
const cancel = (userId: number, id: number) =>
  send(clinic, userId, "POST", `/api/appointments/${id}/cancel`);
const outcome = (userId: number, id: number, value: string) =>
  send(clinic, userId, "POST", `/api/appointments/${id}/outcome`, { outcome: value });

test("patients see only their own appointments", async () => {
  const id = await book();
  const mine = (await send(clinic, ana, "GET", "/api/my-appointments")).json();
  assert.deepEqual(
    mine.map((a: { id: number }) => a.id),
    [id],
  );
  assert.deepEqual((await send(clinic, mihai, "GET", "/api/my-appointments")).json(), []);
});

test("cancelling frees the time for someone else", async () => {
  const id = await book();
  assert.equal((await cancel(ana, id)).json().status, "cancelled");
  await book(mihai);
});

test("only the people involved can cancel", async () => {
  const id = await book();
  assert.equal((await cancel(mihai, id)).statusCode, 404);
  assert.equal((await cancel(mariaUser, id)).statusCode, 404);
  assert.equal((await cancel(ionUser, id)).statusCode, 200);
});

test("cannot cancel twice, or after the start", async () => {
  const id = await book();
  const both = await Promise.all([cancel(ana, id), cancel(reception, id)]);
  assert.deepEqual(both.map((r) => r.statusCode).sort(), [200, 409]);

  const second = await book();
  clinic.clock.now = new Date(TUESDAY_10AM);
  assert.equal((await cancel(ana, second)).statusCode, 409);
});

test("the specialist notes the outcome, but only after the start", async () => {
  const id = await book();
  assert.equal((await outcome(ionUser, id, "completed")).statusCode, 409);

  clinic.clock.now = new Date("2027-03-02T09:00:00Z");
  assert.equal((await outcome(ana, id, "completed")).statusCode, 403);
  assert.equal((await outcome(mariaUser, id, "completed")).statusCode, 404);
  assert.equal((await outcome(ionUser, id, "no_show")).json().status, "no_show");
  assert.equal((await outcome(ionUser, id, "completed")).json().status, "completed");
});

test("the agenda covers whole local days", async () => {
  await book();
  const agenda = async (user: number, query: string) =>
    (await send(clinic, user, "GET", `/api/agenda?${query}`)).json().length;
  assert.equal(await agenda(ionUser, "from=2027-03-02"), 1);
  assert.equal(await agenda(ionUser, "from=2027-03-01"), 0);
  assert.equal(await agenda(ionUser, "from=2027-03-01&days=2"), 1);
  assert.equal(await agenda(reception, "from=2027-03-02"), 1);
});

test("a specialist cannot open a colleague's agenda", async () => {
  await book();
  const url = `/api/agenda?from=2027-03-02&specialistId=${ion}`;
  assert.deepEqual((await send(clinic, mariaUser, "GET", url)).json(), []);
  assert.equal((await send(clinic, ana, "GET", url)).statusCode, 403);
});
