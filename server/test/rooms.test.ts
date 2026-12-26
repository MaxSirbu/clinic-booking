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
  userOfSpecialist,
} from "./support/clinic.ts";

let clinic: Clinic;
let admin: number;
let massage: number;
let ion: number;
let elena: number;

before(async () => {
  clinic = await openClinic();
  admin = await addUser(clinic, "Admin");
  massage = await addService(clinic, { name: "Massage", minutes: 60 });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  elena = await addSpecialist(clinic, { name: "Elena", serviceIds: [massage] });
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  clinic.mailbox.received = [];
  await clinic.pool.query("TRUNCATE appointments, waiting_list, emails, rooms CASCADE");
  await clinic.pool.query("UPDATE services SET break_minutes = 0");
});
after(() => clinic.close());

const TUESDAY_9AM = "2027-03-02T07:00:00.000Z";
const TUESDAY_10AM = "2027-03-02T08:00:00.000Z";

const book = (name: string, specialistId: number, startsAt = TUESDAY_9AM) =>
  bookOnline(clinic, name, { serviceId: massage, specialistId, startsAt });
async function addRoom(name: string) {
  const added = await send(clinic, admin, "POST", "/api/admin/rooms", { name, active: true });
  assert.equal(added.statusCode, 201, added.body);
  await clinic.pool.query("INSERT INTO service_rooms VALUES ($1, $2)", [massage, added.json().id]);
  return added.json().id as number;
}
async function freeTimes(query = "") {
  const url = `/api/availability?serviceId=${massage}&from=2027-03-02&days=1${query}`;
  return (await clinic.app.inject(url)).json().times as {
    startsAt: string;
    specialistIds: number[];
  }[];
}

test("one room is enough for one appointment at a time", async () => {
  await addRoom("Room 1");
  const answers = await Promise.all([book("Ana", ion), book("Maria", elena)]);
  assert.deepEqual(answers.map((a) => a.statusCode).sort(), [201, 409]);
  // The other specialist is free at 09:00, but there is nowhere to work.
  assert.equal((await freeTimes())[0]!.startsAt, TUESDAY_10AM);

  await addRoom("Room 2");
  assert.equal((await freeTimes())[0]!.startsAt, TUESDAY_9AM);
});

test("the database refuses two appointments in one room even without the application", async () => {
  const room = await addRoom("Room 1");
  assert.equal((await book("Ana", ion)).statusCode, 201);
  await clinic.pool.query(
    "INSERT INTO patients (first_name, last_name, phone) VALUES ('X', '', '1')",
  );
  await assert.rejects(
    clinic.pool.query(
      `INSERT INTO appointments (patient_id, specialist_id, service_id, starts_at, ends_at,
                                 busy_until, price_cents, deposit_cents, created_at, room_id)
       VALUES ((SELECT id FROM patients ORDER BY id DESC LIMIT 1), $1, $2,
               $3, $3::timestamptz + interval '1 hour', $3::timestamptz + interval '1 hour',
               0, 0, now(), $4)`,
      [elena, massage, "2027-03-02T07:30:00.000Z", room],
    ),
    /room_is_free/,
  );
});

test("the break after an appointment is not offered", async () => {
  await clinic.pool.query("UPDATE services SET break_minutes = 10");
  await book("Ana", ion);
  const times = await freeTimes(`&specialistId=${ion}`);
  assert.equal(times[0]!.startsAt, "2027-03-02T08:30:00.000Z");
});

test("with anyone, the less busy specialist comes first", async () => {
  assert.deepEqual((await freeTimes())[0]!.specialistIds, [ion, elena]);
  await book("Ana", ion);
  const times = await freeTimes();
  assert.deepEqual(times[0], { startsAt: TUESDAY_9AM, specialistIds: [elena] });
  assert.deepEqual(times[2]!.specialistIds, [elena, ion]);
});

const wait = (name: string, period = { from: "2027-03-02", to: "2027-03-02" }) =>
  clinic.app.inject({
    method: "POST",
    url: "/api/waiting-list",
    remoteAddress: anyAddress(),
    payload: {
      serviceId: massage,
      specialistId: ion,
      ...period,
      consent: true,
      patient: {
        firstName: name,
        lastName: "Rusu",
        email: `${name.toLowerCase()}@example.com`,
        phone: "060 000 000",
      },
    },
  });

test("someone on the waiting list gets one email when a time opens", async () => {
  await clinic.pool.query(
    `INSERT INTO time_off (specialist_id, starts_at, ends_at)
     VALUES ($1, '2027-03-02T08:00Z', '2027-03-02T22:00Z')`,
    [ion],
  );
  const { key } = (await book("Ana", ion)).json();
  assert.equal((await wait("Maria")).statusCode, 204);
  const later = async (minutes: number) => {
    clinic.clock.now = new Date(clinic.clock.now.getTime() + minutes * 60_000);
    await runJobs(clinic.ctx);
    return clinic.mailbox.received.filter((email) => email.to === "maria@example.com");
  };
  assert.equal((await later(6)).length, 0);

  await send(clinic, admin, "POST", `/api/bookings/${key}/cancel`);
  const [email, ...more] = await later(6);
  assert.match(email!.body, /\?service=Massage/);
  assert.equal(more.length, 0);
  assert.equal((await later(6)).length, 1);

  const list = (await send(clinic, admin, "GET", "/api/admin/waiting-list")).json();
  assert.equal(list.length, 1);
  assert.ok(list[0].notifiedAt);
  await clinic.pool.query("DELETE FROM time_off");
});

test("the waiting list refuses strange periods and too many places", async () => {
  assert.equal((await wait("Ana", { from: "2027-03-05", to: "2027-03-02" })).statusCode, 400);
  assert.equal((await wait("Ana", { from: "2027-03-05", to: "2027-08-02" })).statusCode, 400);
  for (let i = 0; i < 5; i++) assert.equal((await wait("Ana")).statusCode, 204);
  assert.equal((await wait("Ana")).json().code, "too_many");
});

test("calendars have the times, but no names of patients", async () => {
  const { key } = (await book("Ana", ion)).json();
  const file = await clinic.app.inject(`/api/bookings/${key}/calendar.ics`);
  assert.match(file.headers["content-type"] as string, /text\/calendar/);
  assert.match(file.body, /DTSTART:20270302T070000Z\r\nDTEND:20270302T080000Z\r\n/);
  assert.ok(file.body.split("\r\n").every((line) => Buffer.byteLength(line) <= 75));

  const ionUser = await userOfSpecialist(clinic, ion);
  const address = async (method: "GET" | "POST", url: string) =>
    new URL((await send(clinic, ionUser, method, url)).json().url).pathname;
  const old = await address("GET", "/api/my-calendar");
  const feed = await clinic.app.inject(old);
  assert.match(feed.body, /SUMMARY:Massage/);
  assert.doesNotMatch(feed.body, /Ana|Rusu/);

  const fresh = await address("POST", "/api/my-calendar/reset");
  assert.equal((await clinic.app.inject(old)).statusCode, 404);
  assert.equal((await clinic.app.inject(fresh)).statusCode, 200);
});
