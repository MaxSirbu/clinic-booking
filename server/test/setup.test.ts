import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, afterEach, before, test } from "node:test";
import { setUpClinic } from "../src/setup-clinic.ts";
import { addUser, type Clinic, openClinic, send } from "./support/clinic.ts";

let clinic: Clinic;
before(async () => {
  clinic = await openClinic();
});
afterEach(() => clinic.pool.query("TRUNCATE users, services, emails RESTART IDENTITY CASCADE"));
after(() => clinic.close());

const file = {
  reception: { name: "Reception", email: "reception@clinic.test" },
  services: [
    { name: "Massage", description: "", durationMinutes: 60, price: 300.5, deposit: 0 },
    { name: "Consultation", description: "", durationMinutes: 30, price: 200, deposit: 0 },
  ],
  specialists: [
    {
      name: "Ion Rusu",
      email: "ion@clinic.test",
      title: "Physiotherapist",
      bio: "",
      address: "Orhei, 1 Example Street",
      services: ["Massage"],
      workingHours: [{ weekday: 1, start: "11:00", end: "13:00" }],
    },
  ],
};
const setUp = (data: unknown) =>
  setUpClinic(clinic.pool, data, clinic.ctx.config, clinic.clock.now);

test("a clinic described in a file can be booked, and nobody receives an email", async () => {
  await setUp(file);

  const services = (await send(clinic, null, "GET", "/api/services")).json();
  assert.deepEqual(
    services.map((s: { name: string; priceCents: number }) => [s.name, s.priceCents]),
    [
      ["Consultation", 20_000],
      ["Massage", 30_050],
    ],
  );
  const [ion] = (await send(clinic, null, "GET", "/api/specialists")).json();
  assert.equal(ion.address, "Orhei, 1 Example Street");
  const massage = services[1].id;
  assert.deepEqual(ion.serviceIds, [massage]);

  const ana = await addUser(clinic, "Ana");
  const booked = await send(clinic, ana, "POST", "/api/appointments", {
    serviceId: massage,
    specialistId: ion.id,
    startsAt: "2027-03-08T09:00:00.000Z",
  });
  assert.equal(booked.statusCode, 201);
  assert.equal(booked.json().address, "Orhei, 1 Example Street");

  const emails = await clinic.pool.query("SELECT kind, body FROM emails");
  assert.equal(emails.rowCount, 1);
  assert.match(emails.rows[0].body, /Address: Orhei, 1 Example Street/);
});

test("the example file in the repository is correct", async () => {
  const example = await readFile(new URL("../../clinic.example.json", import.meta.url), "utf8");
  await setUp(JSON.parse(example));
});

test("the reception chooses its password with the link", async () => {
  const link = await setUp(file);
  const chosen = await send(clinic, null, "POST", "/api/auth/choose-password", {
    token: new URL(link).hash.slice(1),
    password: "four random words together",
  });
  assert.equal(chosen.statusCode, 204);
  const login = await send(clinic, null, "POST", "/api/auth/login", {
    email: "reception@clinic.test",
    password: "four random words together",
  });
  assert.equal(login.json().role, "admin");
});

test("a mistake in the file adds nothing at all", async () => {
  const [ion] = file.specialists;
  const mistakes: [unknown, RegExp][] = [
    [{ ...file, services: [{ ...file.services[0], price: "300" }] }, /\/services\/0\/price/],
    [{ ...file, specialists: [{ ...ion, services: ["Yoga"] }] }, /Ion Rusu offers "Yoga"/],
    [
      {
        ...file,
        specialists: [{ ...ion, workingHours: [{ weekday: 1, start: "13:00", end: "11:00" }] }],
      },
      /The end of a shift/,
    ],
  ];
  for (const [data, message] of mistakes) await assert.rejects(setUp(data), { message });
  const added = await clinic.pool.query("SELECT 1 FROM users UNION ALL SELECT 1 FROM services");
  assert.equal(added.rowCount, 0);
});

test("a database that is in use stays as it is", async () => {
  await addUser(clinic, "Ana");
  await assert.rejects(setUp(file), { message: "The database already has accounts." });
});
