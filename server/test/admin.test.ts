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

let clinic: Clinic;
let admin: number;
let ana: number;
let massage: number;
let ion: number;

before(async () => {
  clinic = await openClinic();
  admin = await addUser(clinic, "Reception", "admin");
  ana = await addUser(clinic, "Ana");
  massage = await addService(clinic, { name: "Massage" });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("DELETE FROM appointments");
  await clinic.pool.query("DELETE FROM time_off");
});
after(() => clinic.close());

const service = {
  name: "Consultation",
  nameEn: "",
  description: "",
  descriptionEn: "",
  durationMinutes: 30,
  priceCents: 25_000,
  depositCents: 5_000,
  active: true,
};

test("every administration route is closed to visitors, patients and specialists", async () => {
  const ionUser = await userOfSpecialist(clinic, ion);
  const routes = [
    ["GET", "/api/admin/services"],
    ["POST", "/api/admin/services"],
    ["PUT", "/api/admin/services/1"],
    ["GET", "/api/admin/specialists"],
    ["POST", "/api/admin/specialists"],
    ["PUT", "/api/admin/specialists/1"],
    ["PUT", "/api/admin/specialists/1/working-hours"],
    ["GET", "/api/admin/specialists/1/time-off"],
    ["POST", "/api/admin/specialists/1/time-off"],
    ["DELETE", "/api/admin/time-off/1"],
    ["GET", "/api/admin/patients?search=ana"],
  ] as const;
  for (const [method, url] of routes) {
    assert.equal((await send(clinic, null, method, url)).statusCode, 401, url);
    assert.equal((await send(clinic, ana, method, url)).statusCode, 403, url);
    assert.equal((await send(clinic, ionUser, method, url)).statusCode, 403, url);
  }
});

test("adds a service and retires it later", async () => {
  const created = await send(clinic, admin, "POST", "/api/admin/services", service);
  assert.equal(created.statusCode, 201, created.body);
  const again = await send(clinic, admin, "POST", "/api/admin/services", service);
  assert.equal(again.statusCode, 409);

  const url = `/api/admin/services/${created.json().id}`;
  await send(clinic, admin, "PUT", url, { ...service, active: false });
  const visible = (await clinic.app.inject("/api/services")).json();
  assert.equal(
    visible.some((s: { name: string }) => s.name === service.name),
    false,
  );
});

test("refuses a deposit bigger than the price", async () => {
  const body = { ...service, name: "Something else", depositCents: 30_000 };
  assert.equal((await send(clinic, admin, "POST", "/api/admin/services", body)).statusCode, 400);
});

test("a new price or duration does not touch existing appointments", async () => {
  const body = { serviceId: massage, specialistId: ion, startsAt: "2027-03-02T08:00:00Z" };
  const { id } = (await send(clinic, ana, "POST", "/api/appointments", body)).json();
  await send(clinic, admin, "PUT", `/api/admin/services/${massage}`, {
    ...service,
    name: "Massage",
    durationMinutes: 90,
    priceCents: 99_000,
  });
  const appointment = (await send(clinic, ana, "GET", `/api/appointments/${id}`)).json();
  assert.equal(appointment.endsAt, "2027-03-02T09:00:00.000Z");
  assert.equal(appointment.priceCents, 30_000);
});

test("adds a specialist with a schedule, who can then be booked", async () => {
  const created = await send(clinic, admin, "POST", "/api/admin/specialists", {
    name: "Elena",
    email: "elena@clinic.test",
    title: "Doctor",
    titleEn: "",
    bio: "",
    bioEn: "",
    address: "1 Example Street",
    active: true,
    serviceIds: [massage],
  });
  assert.equal(created.statusCode, 201, created.body);
  const { id } = created.json();
  const hours = [{ weekday: 2, start: "10:00", end: "14:00" }];
  const saved = await send(
    clinic,
    admin,
    "PUT",
    `/api/admin/specialists/${id}/working-hours`,
    hours,
  );
  assert.equal(saved.statusCode, 204, saved.body);

  const all = (await send(clinic, admin, "GET", "/api/admin/specialists")).json();
  assert.deepEqual(all.find((s: { id: number }) => s.id === id).workingHours, hours);
  const free = await clinic.app.inject(
    `/api/availability?serviceId=${massage}&specialistId=${id}&from=2027-03-01`,
  );
  assert.equal(free.json().starts[0], "2027-03-02T08:00:00.000Z");
});

test("refuses a schedule that makes no sense", async () => {
  const url = `/api/admin/specialists/${ion}/working-hours`;
  const status = async (hours: object[]) =>
    (await send(clinic, admin, "PUT", url, hours)).statusCode;
  assert.equal(await status([{ weekday: 1, start: "14:00", end: "09:00" }]), 400);
  assert.equal(await status([{ weekday: 1, start: "24:00", end: "25:00" }]), 400);
  assert.equal(
    await status([
      { weekday: 1, start: "12:00", end: "15:00" },
      { weekday: 1, start: "09:00", end: "13:00" },
    ]),
    400,
  );
});

test("time off closes whole days, unless patients are already booked", async () => {
  const url = `/api/admin/specialists/${ion}/time-off`;
  const holiday = { from: "2027-03-03", to: "2027-03-04", reason: "Holiday" };
  const created = await send(clinic, admin, "POST", url, holiday);
  assert.equal(created.statusCode, 201, created.body);
  assert.deepEqual((await send(clinic, admin, "GET", url)).json(), [
    { id: created.json().id, ...holiday },
  ]);

  const body = { serviceId: massage, specialistId: ion, startsAt: "2027-03-03T08:00:00Z" };
  assert.equal((await send(clinic, ana, "POST", "/api/appointments", body)).statusCode, 409);

  await send(clinic, ana, "POST", "/api/appointments", {
    ...body,
    startsAt: "2027-03-05T07:00:00Z",
  });
  const refused = await send(clinic, admin, "POST", url, {
    ...holiday,
    from: "2027-03-05",
    to: "2027-03-05",
  });
  assert.equal(refused.statusCode, 409);
  assert.equal((await send(clinic, admin, "GET", url)).json().length, 1);
});

test("the reception finds patients, and only patients", async () => {
  const search = async (text: string) =>
    (await send(clinic, admin, "GET", `/api/admin/patients?search=${text}`))
      .json()
      .map((p: { name: string }) => p.name);
  assert.deepEqual(await search("ANA"), ["Ana"]);
  assert.deepEqual(await search("ion"), []);
  assert.deepEqual(await search("%25%25"), []);
});
