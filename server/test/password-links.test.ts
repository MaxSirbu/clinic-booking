import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { runJobs } from "../src/jobs.ts";
import { addUser, type Clinic, MONDAY_8AM, openClinic, send, signInAs } from "./support/clinic.ts";

const PASSWORD = "a new and long password";
let clinic: Clinic;
let ana: number;

before(async () => {
  clinic = await openClinic();
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  clinic.mailbox.received = [];
  await clinic.pool.query("DELETE FROM users");
  ana = await addUser(clinic, "Ana");
});
after(() => clinic.close());

const forgot = (email: string) =>
  send(clinic, null, "POST", "/api/auth/forgot-password", { email });
const choose = (token: string, password = PASSWORD) =>
  send(clinic, null, "POST", "/api/auth/choose-password", { token, password });
const login = (email: string) =>
  send(clinic, null, "POST", "/api/auth/login", { email, password: PASSWORD });

async function tokenFromEmail(): Promise<string> {
  await runJobs(clinic.ctx);
  return clinic.mailbox.received.at(-1)!.body.match(/new-password#(\S+)/)![1]!;
}

test("a forgotten password can be replaced once, which ends the old sessions", async () => {
  const oldSession = await signInAs(clinic, ana);
  await forgot("Ana@example.com");
  const token = await tokenFromEmail();

  assert.equal((await choose(token)).statusCode, 204);
  assert.equal((await login("ana@example.com")).statusCode, 200);
  assert.equal((await choose(token)).statusCode, 400);
  const me = await clinic.app.inject({ url: "/api/auth/me", headers: oldSession });
  assert.equal(me.json(), null);
});

test("the link stops working after an hour", async () => {
  await forgot("ana@example.com");
  const token = await tokenFromEmail();
  clinic.clock.now = new Date("2027-03-01T07:00:00Z");
  assert.equal((await choose(token)).statusCode, 400);
});

test("does not reveal whether an account exists", async () => {
  const known = await forgot("ana@example.com");
  const unknown = await forgot("nobody@example.com");
  assert.equal(known.statusCode, 204);
  assert.equal(unknown.statusCode, 204);
  await runJobs(clinic.ctx);
  assert.equal(clinic.mailbox.received.length, 1);
});

test("the link does not stay in the database after the email was sent", async () => {
  await forgot("ana@example.com");
  await runJobs(clinic.ctx);
  const emails = await clinic.pool.query("SELECT body FROM emails ORDER BY id DESC LIMIT 1");
  assert.equal(emails.rows[0].body, "");
});

test("a new specialist chooses a password from the invitation and sees their agenda", async () => {
  const admin = await addUser(clinic, "Reception", "admin");
  const created = await send(clinic, admin, "POST", "/api/admin/specialists", {
    name: "Elena",
    email: "elena@clinic.test",
    title: "Doctor",
    titleEn: "",
    bio: "",
    bioEn: "",
    address: "1 Example Street",
    active: true,
    serviceIds: [],
  });
  assert.equal(created.statusCode, 201, created.body);
  await choose(await tokenFromEmail());

  const session = (await login("elena@clinic.test")).cookies[0]!;
  const agenda = await clinic.app.inject({
    url: "/api/agenda?from=2027-03-02",
    headers: { cookie: `session=${session.value}` },
  });
  assert.equal(agenda.statusCode, 200);
});
