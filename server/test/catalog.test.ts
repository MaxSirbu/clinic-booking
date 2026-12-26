import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { addService, addSpecialist, type Clinic, openClinic } from "./support/clinic.ts";

let clinic: Clinic;
before(async () => {
  clinic = await openClinic();
});
after(() => clinic.close());

test("shows only active services and specialists", async () => {
  const massage = await addService(clinic, { name: "Massage", minutes: 50 });
  await addService(clinic, { name: "Retired service", active: false });
  const ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  await addSpecialist(clinic, { name: "Vasile", serviceIds: [massage], active: false });

  const services = (await clinic.app.inject("/api/services")).json();
  assert.deepEqual(
    services.map((s: { id: number; durationMinutes: number }) => [s.id, s.durationMinutes]),
    [[massage, 50]],
  );

  const specialists = (await clinic.app.inject("/api/specialists")).json();
  assert.deepEqual(
    specialists.map((s: { id: number; serviceIds: number[] }) => [s.id, s.serviceIds]),
    [[ion, [massage]]],
  );
});

test("never shows a specialist's email", async () => {
  const body = (await clinic.app.inject("/api/specialists")).body;
  assert.doesNotMatch(body, /@/);
});

test("answers the health check", async () => {
  assert.equal((await clinic.app.inject("/api/health")).statusCode, 200);
});
