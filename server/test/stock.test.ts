import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { ProductView, StockMove } from "../src/schemas.ts";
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
let admin: number;
let massage: number;
let ion: number;
let oil: number;

before(async () => {
  clinic = await openClinic();
  admin = await addUser(clinic, "Owner");
  massage = await addService(clinic, { name: "Massage" });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("TRUNCATE patients, appointments, products, ledger CASCADE");
  oil = (await ask("POST", "", { name: "Oil", unit: "ml", lowAt: 100, active: true })).json().id;
});
after(() => clinic.close());

const ask = (method: "GET" | "POST" | "PUT", path: string, body?: object) =>
  send(clinic, admin, method, `/api/admin/products${path}`, body);
const left = async () =>
  ((await ask("GET", "")).json() as ProductView[]).find((p) => p.id === oil)!.left;
const reasons = async () =>
  ((await ask("GET", `/${oil}/moves`)).json() as StockMove[]).map((m) => [m.reason, m.change]);

test("a purchase fills the stock and can be written as an expense", async () => {
  await ask("POST", `/${oil}/purchases`, { quantity: 500, cost: null });
  const cost = { amountCents: 12_000, method: "cash" };
  assert.equal((await ask("POST", `/${oil}/purchases`, { quantity: 250, cost })).statusCode, 201);
  assert.equal(await left(), 750);
  const ledger = await send(
    clinic,
    admin,
    "GET",
    "/api/admin/ledger?from=2027-03-01&to=2027-03-01",
  );
  assert.equal(ledger.json().expenseCents, 12_000);
  assert.equal(ledger.json().entries[0].category, "supplies");
});

test("counting the shelf writes only the difference", async () => {
  await ask("POST", `/${oil}/purchases`, { quantity: 500, cost: null });
  await ask("POST", `/${oil}/count`, { left: 480, note: "Spilled" });
  await ask("POST", `/${oil}/count`, { left: 480, note: "Again" });
  assert.deepEqual(await reasons(), [
    ["correction", -20],
    ["purchase", 500],
  ]);
});

test("a completed visit uses its products, and changing the outcome gives them back", async () => {
  await ask("POST", `/${oil}/purchases`, { quantity: 500, cost: null });
  const saved = await send(clinic, admin, "PUT", `/api/admin/services/${massage}`, {
    name: "Massage",
    nameEn: "",
    description: "",
    descriptionEn: "",
    durationMinutes: 60,
    breakMinutes: 0,
    priceCents: 30_000,
    depositCents: 0,
    active: true,
    roomIds: [],
    products: [{ productId: oil, quantity: 30 }],
  });
  assert.equal(saved.statusCode, 200, saved.body);

  await bookOnline(clinic, "Ana", {
    serviceId: massage,
    specialistId: ion,
    startsAt: "2027-03-01T07:00:00.000Z",
  });
  clinic.clock.now = new Date("2027-03-01T08:00:00Z");
  const visit = (await clinic.pool.query("SELECT id FROM appointments")).rows[0].id;
  const record = (outcome: string) =>
    send(clinic, admin, "POST", `/api/appointments/${visit}/outcome`, { outcome });

  await record("completed");
  await record("completed");
  assert.equal(await left(), 470);
  await record("no_show");
  assert.equal(await left(), 500);
  await record("completed");
  assert.equal(await left(), 470);
});

test("two products cannot share a name", async () => {
  const again = await ask("POST", "", { name: "Oil", unit: "l", lowAt: 0, active: true });
  assert.equal(again.statusCode, 409);
});
