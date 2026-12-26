import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import {
  addService,
  addSpecialist,
  type Clinic,
  MONDAY_8AM,
  openClinic,
} from "./support/clinic.ts";

let clinic: Clinic;
let massage: number;
let ion: number;

before(async () => {
  clinic = await openClinic();
  massage = await addService(clinic, { name: "Massage", minutes: 60 });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("DELETE FROM time_off");
});
after(() => clinic.close());

async function starts(from: string, days = 1): Promise<string[]> {
  const response = await clinic.app.inject(
    `/api/availability?serviceId=${massage}&specialistId=${ion}&from=${from}&days=${days}`,
  );
  assert.equal(response.statusCode, 200, response.body);
  return response.json().times.map((time: { startsAt: string }) => time.startsAt);
}

test("offers the working hours of the day, without the lunch break", async () => {
  // 09:00 in Chisinau is 07:00 UTC in winter.
  const times = (await starts("2027-03-02")).map((t) => t.slice(11, 16));
  assert.deepEqual(times, [
    ...["07:00", "07:30", "08:00", "08:30", "09:00"],
    ...["11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00"],
  ]);
});

test("offers nothing at the weekend", async () => {
  assert.deepEqual(await starts("2027-03-06", 2), []);
});

test("keeps 09:00 local time after the clocks change", async () => {
  const before = await starts("2027-03-26");
  const afterChange = await starts("2027-03-29");
  assert.equal(before[0], "2027-03-26T07:00:00.000Z");
  assert.equal(afterChange[0], "2027-03-29T06:00:00.000Z");
});

test("needs an hour of notice", async () => {
  clinic.clock.now = new Date("2027-03-01T07:10:00Z");
  assert.equal((await starts("2027-03-01"))[0], "2027-03-01T08:30:00.000Z");
});

test("opens bookings only 60 days ahead", async () => {
  assert.deepEqual(await starts("2027-05-03"), []);
});

test("hides time off", async () => {
  await clinic.pool.query(
    `INSERT INTO time_off (specialist_id, starts_at, ends_at)
     VALUES ($1, '2027-03-02T00:00Z', '2027-03-02T12:00Z')`,
    [ion],
  );
  assert.equal((await starts("2027-03-02"))[0], "2027-03-02T12:00:00.000Z");
});

test("answers 404 when the specialist does not offer the service", async () => {
  const other = await addService(clinic, { name: "Consultation" });
  const response = await clinic.app.inject(
    `/api/availability?serviceId=${other}&specialistId=${ion}&from=2027-03-02`,
  );
  assert.equal(response.statusCode, 404);
});

test("refuses a date that does not exist", async () => {
  const response = await clinic.app.inject(
    `/api/availability?serviceId=${massage}&specialistId=${ion}&from=2027-02-30`,
  );
  assert.equal(response.statusCode, 400);
});
