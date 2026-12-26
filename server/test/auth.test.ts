import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { addUser, type Clinic, MONDAY_8AM, openClinic, signInAs } from "./support/clinic.ts";

const PASSWORD = "a password that is long enough";
let clinic: Clinic;

before(async () => {
  clinic = await openClinic();
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("DELETE FROM users");
});
after(() => clinic.close());

const post = (path: string, payload?: object, headers = {}) =>
  clinic.app.inject({ method: "POST", url: `/api/auth/${path}`, payload, headers });
const me = (cookie: string) =>
  clinic.app.inject({ url: "/api/auth/me", headers: { cookie: `session=${cookie}` } });
const register = (extra = {}) =>
  post("register", {
    email: "ana@example.com",
    password: PASSWORD,
    fullName: "Ana Rusu",
    ...extra,
  });

test("registers a patient, who is signed in right away", async () => {
  const response = await register();
  assert.equal(response.statusCode, 201);
  const cookie = response.cookies[0]!;
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, "Lax");
  assert.equal((await me(cookie.value)).json().fullName, "Ana Rusu");
});

test("nobody can register as an administrator", async () => {
  assert.equal((await register({ role: "admin" })).json().role, "patient");
});

test("keeps neither the password nor the session token in the database", async () => {
  const token = (await register()).cookies[0]!.value;
  const user = await clinic.pool.query("SELECT password_hash FROM users");
  assert.match(user.rows[0].password_hash, /^\$argon2id\$/);
  const session = await clinic.pool.query("SELECT token_hash FROM sessions");
  assert.notEqual(session.rows[0].token_hash.toString("base64url"), token);
});

test("refuses a second account with the same email", async () => {
  await register();
  assert.equal((await register({ email: "ANA@example.com" })).statusCode, 409);
});

test("refuses a short password", async () => {
  assert.equal((await register({ password: "short" })).statusCode, 400);
});

test("gives the same answer for a wrong password and an unknown email", async () => {
  await register();
  const wrong = await post("login", { email: "ana@example.com", password: "another password" });
  const unknown = await post("login", { email: "ion@example.com", password: PASSWORD });
  assert.equal(wrong.statusCode, 401);
  assert.equal(unknown.statusCode, 401);
  assert.equal(wrong.body, unknown.body);
});

test("nobody can sign in to an account that has no password yet", async () => {
  await addUser(clinic, "Invitat");
  const response = await post("login", { email: "invitat@example.com", password: "" });
  assert.equal(response.statusCode, 401);
});

test("signing out ends the session on the server too", async () => {
  await register();
  const login = await post("login", { email: "ana@example.com", password: PASSWORD });
  const token = login.cookies[0]!.value;
  await post("logout", undefined, { cookie: `session=${token}` });
  assert.equal((await me(token)).json(), null);
});

test("a session ends after 14 days", async () => {
  const headers = await signInAs(clinic, await addUser(clinic, "Ana"));
  clinic.clock.now = new Date("2027-03-16T06:00:00Z");
  const response = await clinic.app.inject({ url: "/api/auth/me", headers });
  assert.equal(response.json(), null);
});
