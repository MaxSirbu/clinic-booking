import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { hashPassword } from "../src/auth/passwords.ts";
import { addUser, type Clinic, MONDAY_8AM, openClinic, signInAs } from "./support/clinic.ts";

const PASSWORD = "a password that is long enough";
let clinic: Clinic;

before(async () => {
  clinic = await openClinic();
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  await clinic.pool.query("DELETE FROM users");
  const ana = await addUser(clinic, "Ana", "reception");
  await clinic.pool.query("UPDATE users SET password_hash = $2 WHERE id = $1", [
    ana,
    await hashPassword(PASSWORD),
  ]);
});
after(() => clinic.close());

const post = (path: string, payload?: object, headers = {}) =>
  clinic.app.inject({ method: "POST", url: `/api/auth/${path}`, payload, headers });
const me = (cookie: string) =>
  clinic.app.inject({ url: "/api/auth/me", headers: { cookie: `session=${cookie}` } });
const login = (extra = {}) =>
  post("login", { email: "ana@clinic.test", password: PASSWORD, ...extra });

test("signs in with a cookie that pages and other sites cannot use", async () => {
  const response = await login({ email: "ANA@clinic.test" });
  assert.equal(response.statusCode, 200);
  const cookie = response.cookies[0]!;
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, "Lax");
  const user = (await me(cookie.value)).json();
  assert.deepEqual([user.fullName, user.role], ["Ana", "reception"]);
});

test("nobody can create an account by themselves", async () => {
  const response = await post("register", { email: "x@clinic.test", password: PASSWORD });
  assert.equal(response.statusCode, 404);
});

test("keeps neither the password nor the session token in the database", async () => {
  const token = (await login()).cookies[0]!.value;
  const user = await clinic.pool.query("SELECT password_hash FROM users");
  assert.match(user.rows[0].password_hash, /^\$argon2id\$/);
  const session = await clinic.pool.query("SELECT token_hash FROM sessions");
  assert.notEqual(session.rows[0].token_hash.toString("base64url"), token);
});

test("gives the same answer for a wrong password and an unknown email", async () => {
  const wrong = await login({ password: "another password" });
  const unknown = await login({ email: "ion@clinic.test" });
  assert.equal(wrong.statusCode, 401);
  assert.equal(unknown.statusCode, 401);
  assert.equal(wrong.body, unknown.body);
});

test("nobody can sign in to an account that has no password yet", async () => {
  await addUser(clinic, "Invited");
  const response = await login({ email: "invited@clinic.test", password: "" });
  assert.equal(response.statusCode, 401);
});

test("signing out ends the session on the server too", async () => {
  const token = (await login()).cookies[0]!.value;
  await post("logout", undefined, { cookie: `session=${token}` });
  assert.equal((await me(token)).json(), null);
});

test("a session ends after 14 days", async () => {
  const headers = await signInAs(clinic, await addUser(clinic, "Maria"));
  clinic.clock.now = new Date("2027-03-16T06:00:00Z");
  const response = await clinic.app.inject({ url: "/api/auth/me", headers });
  assert.equal(response.json(), null);
});
