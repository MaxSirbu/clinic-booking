import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { runJobs } from "../src/jobs.ts";
import type { TeamMember } from "../src/schemas.ts";
import { addUser, type Clinic, MONDAY_8AM, openClinic, send, signInAs } from "./support/clinic.ts";

const PASSWORD = "a new and long password";
let clinic: Clinic;
let admin: number;

before(async () => {
  clinic = await openClinic();
});
beforeEach(async () => {
  clinic.clock.now = new Date(MONDAY_8AM);
  clinic.mailbox.received = [];
  await clinic.pool.query("DELETE FROM users");
  admin = await addUser(clinic, "Owner");
});
after(() => clinic.close());

const add = (role = "reception", email = "vera@clinic.test") =>
  send(clinic, admin, "POST", "/api/admin/team", { fullName: "Vera", email, role });
const access = (id: number, allowed: boolean) =>
  send(clinic, admin, "PUT", `/api/admin/team/${id}/access`, { allowed });
const login = () =>
  send(clinic, null, "POST", "/api/auth/login", { email: "vera@clinic.test", password: PASSWORD });

async function choosePassword() {
  await runJobs(clinic.ctx);
  const token = clinic.mailbox.received.at(-1)!.body.match(/new-password#(\S+)/)![1]!;
  return send(clinic, null, "POST", "/api/auth/choose-password", { token, password: PASSWORD });
}

test("a new receptionist is invited, and works without seeing the money", async () => {
  const added = await add();
  assert.equal(added.statusCode, 201, added.body);
  assert.equal((await choosePassword()).statusCode, 204);
  assert.equal((await login()).json().role, "reception");

  const vera = added.json().id;
  const status = async (url: string) => (await send(clinic, vera, "GET", url)).statusCode;
  assert.equal(await status("/api/admin/patients"), 200);
  assert.equal(await status("/api/admin/ledger?from=2027-03-01&to=2027-03-31"), 403);
  assert.equal(await status("/api/admin/payroll?until=2027-03-31"), 403);
  assert.equal(await status("/api/admin/report?from=2027-03-01&to=2027-03-31"), 403);
  assert.equal(await status("/api/admin/team"), 403);
});

test("a closed account is signed out at once and cannot come back", async () => {
  const vera = (await add()).json().id;
  await choosePassword();
  const session = await signInAs(clinic, vera);

  assert.equal((await access(vera, false)).statusCode, 204);
  const me = await clinic.app.inject({ url: "/api/auth/me", headers: session });
  assert.equal(me.json(), null);
  assert.equal((await login()).statusCode, 401);
  clinic.mailbox.received = [];
  await send(clinic, null, "POST", "/api/auth/forgot-password", { email: "vera@clinic.test" });
  await runJobs(clinic.ctx);
  assert.equal(clinic.mailbox.received.length, 0);

  await access(vera, true);
  assert.equal((await login()).statusCode, 200);
});

test("the invitation can be sent again until a password is chosen", async () => {
  const vera = (await add()).json().id;
  const again = () => send(clinic, admin, "POST", `/api/admin/team/${vera}/invite`);
  assert.equal((await again()).statusCode, 204);
  await choosePassword();
  assert.equal((await again()).statusCode, 404);
});

test("lists everyone, and nobody closes their own account", async () => {
  await add("admin");
  const team = (await send(clinic, admin, "GET", "/api/admin/team")).json() as TeamMember[];
  assert.deepEqual(
    team.map((m) => [m.fullName, m.role, m.invited, m.disabled]),
    [
      ["Owner", "admin", true, false],
      ["Vera", "admin", true, false],
    ],
  );
  assert.equal((await access(admin, false)).statusCode, 409);
});

test("an email belongs to one account", async () => {
  await add();
  assert.equal((await add("admin", "VERA@clinic.test")).statusCode, 409);
});
