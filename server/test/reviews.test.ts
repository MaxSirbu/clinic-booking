import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { runJobs } from "../src/jobs.ts";
import {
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
let admin: number;
let desk: number;
let massage: number;
let ion: number;

before(async () => {
  clinic = await openClinic();
  admin = await addUser(clinic, "Owner");
  desk = await addUser(clinic, "Vera", "reception");
  massage = await addService(clinic, { name: "Massage" });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  clinic.mailbox.received = [];
  await clinic.pool.query("TRUNCATE patients, appointments, emails CASCADE");
});
after(() => clinic.close());

/** A visit on Monday from 09:00 to 10:00, which is over at 10:00. */
async function visit(outcome: "completed" | "no_show" | null = "completed", hour = "07") {
  const startsAt = `2027-03-01T${hour}:00:00.000Z`;
  clinic.clock.now = new Date("2027-02-28T06:00:00Z");
  const booked = await bookOnline(clinic, "Ana", {
    serviceId: massage,
    specialistId: ion,
    startsAt,
  });
  assert.equal(booked.statusCode, 201, booked.body);
  const { key } = booked.json();
  clinic.clock.now = new Date(Date.parse(startsAt) + 60 * 60_000);
  if (outcome) {
    const row = await clinic.pool.query("SELECT id FROM appointments WHERE key = $1", [key]);
    const url = `/api/appointments/${row.rows[0].id}/outcome`;
    assert.equal((await send(clinic, desk, "POST", url, { outcome })).statusCode, 200);
  }
  return key as string;
}
const review = (key: string, rating: number, comment = "") =>
  clinic.app.inject({
    method: "POST",
    url: `/api/bookings/${key}/review`,
    remoteAddress: anyAddress(),
    payload: { rating, comment },
  });
const requests = () =>
  clinic.mailbox.received.filter((email) => email.subject.startsWith("How was your visit"));

test("asks for a review once, an hour after the visit", async () => {
  await visit();
  await runJobs(clinic.ctx);
  assert.equal(requests().length, 0);

  clinic.clock.now = new Date("2027-03-01T09:00:00Z");
  await runJobs(clinic.ctx);
  await runJobs(clinic.ctx);
  assert.equal(requests().length, 1);
  assert.match(requests()[0]!.body, /\/appointment\/[0-9a-f-]{36}/);
});

test("does not ask someone who did not come, or who already answered", async () => {
  await visit("no_show");
  await review(await visit("completed", "08"), 5);
  clinic.clock.now = new Date("2027-03-01T12:00:00Z");
  await runJobs(clinic.ctx);
  assert.equal(requests().length, 0);
});

test("only a completed visit can be reviewed", async () => {
  assert.equal((await review(await visit(null), 5)).statusCode, 409);
  assert.equal((await review(await visit("no_show", "08"), 5)).statusCode, 409);
});

test("everyone sees the average, and only the administrator sees the comments", async () => {
  const first = await visit();
  await review(first, 1, "By mistake");
  const changed = await review(first, 4, "  Very careful  ");
  assert.deepEqual(changed.json().review, { rating: 4, comment: "Very careful" });
  await review(await visit("completed", "08"), 5);

  const specialists = await send(clinic, null, "GET", "/api/specialists");
  assert.equal(specialists.json()[0].rating, 4.5);
  assert.equal(specialists.json()[0].reviews, 2);
  assert.doesNotMatch(specialists.body, /careful/);

  const reviews = (await send(clinic, admin, "GET", "/api/admin/reviews")).json();
  assert.deepEqual(
    reviews.map((r: { patientName: string; comment: string }) => [r.patientName, r.comment]),
    [
      ["Ana Rusu", ""],
      ["Ana Rusu", "Very careful"],
    ],
  );
});

test("a rating is a whole number from 1 to 5", async () => {
  const key = await visit();
  for (const rating of [0, 6, 4.5]) assert.equal((await review(key, rating)).statusCode, 400);
});
