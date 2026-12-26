import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import Stripe from "stripe";
import { loadConfig } from "../src/config.ts";
import { runJobs } from "../src/jobs.ts";
import { createPaymentProvider } from "../src/payments/provider.ts";
import {
  addService,
  addSpecialist,
  addUser,
  type Clinic,
  MONDAY_8AM,
  openClinic,
  send,
} from "./support/clinic.ts";

const WEDNESDAY_10AM = "2027-03-03T08:00:00.000Z";
const AFTER_THE_HOLD = "2027-03-01T06:40:00Z";
const WEBHOOK_SECRET = "whsec_only_for_tests";

const stripeConfig = loadConfig({
  PAYMENTS: "stripe",
  STRIPE_SECRET_KEY: "sk_test_not_a_real_key",
  STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
});

let clinic: Clinic;
let massage: number;
let ion: number;
let ana: number;
let mihai: number;
let admin: number;
let pages = 0;

before(async () => {
  clinic = await openClinic({
    payments: {
      ...createPaymentProvider(stripeConfig)!,
      // The one part that would need the internet. The rest is the real Stripe code.
      async createCheckout() {
        pages += 1;
        return { sessionId: `cs_test_${pages}`, url: `https://checkout.stripe.test/${pages}` };
      },
    },
  });
  massage = await addService(clinic, { name: "Massage", price: 40_000, deposit: 10_000 });
  ion = await addSpecialist(clinic, { name: "Ion", serviceIds: [massage] });
  ana = await addUser(clinic, "Ana");
  mihai = await addUser(clinic, "Mihai");
  admin = await addUser(clinic, "Reception", "admin");
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  clinic.mailbox.received = [];
  await clinic.pool.query("DELETE FROM appointments");
  await clinic.pool.query("DELETE FROM emails");
});
after(() => clinic.close());

const tryToBook = (userId: number, extra = {}) =>
  send(clinic, userId, "POST", "/api/appointments", {
    serviceId: massage,
    specialistId: ion,
    startsAt: WEDNESDAY_10AM,
    ...extra,
  });
const pay = (userId: number, id: number) =>
  send(clinic, userId, "POST", `/api/appointments/${id}/pay`);
const cancel = (userId: number, id: number) =>
  send(clinic, userId, "POST", `/api/appointments/${id}/cancel`);
const look = async (id: number) =>
  (await send(clinic, admin, "GET", `/api/appointments/${id}`)).json();

/** Books and opens the payment page. */
async function bookAndOpenPayment(userId = ana) {
  const booked = await tryToBook(userId);
  assert.equal(booked.statusCode, 201, booked.body);
  const { id } = booked.json();
  const page = await pay(userId, id);
  assert.equal(page.statusCode, 200, page.body);
  return { id, session: `cs_test_${pages}`, url: page.json().url };
}

/** What Stripe sends us, signed the way Stripe signs it. */
function stripeSays(session: string, options: { status?: string; secret?: string } = {}) {
  const payload = JSON.stringify({
    id: "evt_test",
    object: "event",
    type: "checkout.session.completed",
    data: { object: { id: session, payment_status: options.status ?? "paid" } },
  });
  const signature = Stripe.webhooks.generateTestHeaderString({
    payload,
    secret: options.secret ?? WEBHOOK_SECRET,
  });
  return clinic.app.inject({
    method: "POST",
    url: "/api/webhooks/stripe",
    headers: { "content-type": "application/json", "stripe-signature": signature },
    payload,
  });
}

test("holds the time until the deposit is paid, then confirms once", async () => {
  const { id, session } = await bookAndOpenPayment();
  assert.equal((await look(id)).status, "awaiting_payment");
  assert.equal((await tryToBook(mihai)).statusCode, 409);

  for (let i = 0; i < 3; i++) assert.equal((await stripeSays(session)).statusCode, 200);
  const appointment = await look(id);
  assert.equal(appointment.status, "confirmed");
  assert.equal(appointment.paymentStatus, "paid");
  assert.equal(appointment.holdExpiresAt, null);

  await runJobs(clinic.ctx);
  assert.deepEqual(
    clinic.mailbox.received.map((email) => email.subject),
    ["Appointment confirmed"],
  );
});

test("asking for the payment page twice gives the same page", async () => {
  const { id, url } = await bookAndOpenPayment();
  assert.equal((await pay(ana, id)).json().url, url);
  assert.equal((await pay(mihai, id)).statusCode, 404);
});

test("ignores notifications that Stripe did not sign", async () => {
  const { id, session } = await bookAndOpenPayment();
  assert.equal((await stripeSays(session, { secret: "whsec_forged" })).statusCode, 400);
  assert.equal((await look(id)).status, "awaiting_payment");
});

test("does not confirm while the money is still on its way", async () => {
  const { id, session } = await bookAndOpenPayment();
  await stripeSays(session, { status: "unpaid" });
  assert.equal((await look(id)).status, "awaiting_payment");
});

test("an unpaid time becomes free again", async () => {
  const { id } = await bookAndOpenPayment();
  clinic.clock.now = new Date(AFTER_THE_HOLD);
  await runJobs(clinic.ctx);
  assert.equal((await look(id)).status, "expired");
  assert.equal((await tryToBook(mihai)).statusCode, 201);
});

test("a late payment brings the appointment back when the time is still free", async () => {
  const { id, session } = await bookAndOpenPayment();
  clinic.clock.now = new Date(AFTER_THE_HOLD);
  await runJobs(clinic.ctx);
  await stripeSays(session);
  assert.equal((await look(id)).status, "confirmed");
});

test("a late payment is returned when someone else took the time", async () => {
  const { id, session } = await bookAndOpenPayment();
  clinic.clock.now = new Date(AFTER_THE_HOLD);
  await runJobs(clinic.ctx);
  await tryToBook(mihai);
  assert.equal((await stripeSays(session)).statusCode, 200);

  const appointment = await look(id);
  assert.equal(appointment.status, "expired");
  assert.equal(appointment.paymentStatus, "refund_due");
  await runJobs(clinic.ctx);
  assert.match(clinic.mailbox.received.at(-1)!.subject, /too late/);
});

describe("the deposit after a cancellation", () => {
  async function paidAppointment() {
    const { id, session } = await bookAndOpenPayment();
    await stripeSays(session);
    return id;
  }

  test("is returned when the patient cancels a day before", async () => {
    const id = await paidAppointment();
    assert.equal((await cancel(ana, id)).json().paymentStatus, "refund_due");

    const due = (await send(clinic, admin, "GET", "/api/admin/refunds")).json();
    assert.deepEqual(
      due.map((a: { id: number }) => a.id),
      [id],
    );
    await send(clinic, admin, "POST", `/api/admin/refunds/${id}`);
    assert.equal((await look(id)).paymentStatus, "refunded");
    assert.equal((await send(clinic, admin, "POST", `/api/admin/refunds/${id}`)).statusCode, 404);
  });

  test("is kept when the patient cancels later than that", async () => {
    const id = await paidAppointment();
    clinic.clock.now = new Date("2027-03-02T08:00:01Z");
    assert.equal((await cancel(ana, id)).json().paymentStatus, "paid");
  });

  test("is always returned when the clinic cancels", async () => {
    const id = await paidAppointment();
    clinic.clock.now = new Date("2027-03-03T07:00:00Z");
    assert.equal((await cancel(admin, id)).json().paymentStatus, "refund_due");
  });
});

test("the reception books without an online deposit", async () => {
  assert.equal((await tryToBook(admin, { patientId: ana })).json().status, "confirmed");
});

test("the demo page exists only in demo mode, and only for the right patient", async () => {
  const missing = await send(clinic, ana, "POST", "/api/demo-payments/x");
  assert.equal(missing.statusCode, 404);

  const demo = await openClinic({
    payments: createPaymentProvider(loadConfig({ PAYMENTS: "demo" })),
  });
  try {
    const service = await addService(demo, { name: "Massage", deposit: 5_000 });
    const specialist = await addSpecialist(demo, { name: "Ion", serviceIds: [service] });
    const patient = await addUser(demo, "Ana");
    const other = await addUser(demo, "Mihai");
    const body = { serviceId: service, specialistId: specialist, startsAt: WEDNESDAY_10AM };
    const { id } = (await send(demo, patient, "POST", "/api/appointments", body)).json();
    const { url } = (await send(demo, patient, "POST", `/api/appointments/${id}/pay`)).json();
    const payUrl = `/api/demo-payments/${url.split("/").at(-1)}`;

    assert.equal((await send(demo, other, "POST", payUrl)).statusCode, 404);
    assert.deepEqual((await send(demo, patient, "POST", payUrl)).json(), { appointmentId: id });
    const after = await send(demo, patient, "GET", `/api/appointments/${id}`);
    assert.equal(after.json().status, "confirmed");
  } finally {
    await demo.close();
  }
});

test("refuses real Stripe keys", () => {
  assert.throws(
    () =>
      loadConfig({
        PAYMENTS: "stripe",
        STRIPE_SECRET_KEY: "sk_live_x",
        STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
      }),
    /test key/,
  );
});
