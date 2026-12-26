import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Clinic, openClinic } from "./support/clinic.ts";

let clinic: Clinic;
before(async () => {
  clinic = await openClinic();
});
after(() => clinic.close());

const login = (headers = {}) =>
  clinic.app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { host: "clinic.test", ...headers },
    payload: { email: "ana@example.com", password: "guess" },
  });

test("refuses changes requested by another site", async () => {
  assert.equal((await login({ origin: "https://evil.test" })).statusCode, 403);
  assert.equal((await login({ origin: "null" })).statusCode, 403);
  assert.equal((await login({ origin: "https://clinic.test" })).statusCode, 401);
});

test("stops password guessing after 10 tries in a minute", async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) statuses.push((await login()).statusCode);
  assert.equal(statuses.at(-1), 429);
});

test("one visitor cannot flood the agenda or somebody's mailbox", async () => {
  for (const url of ["/api/bookings", "/api/bookings/find"]) {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      const answer = await clinic.app.inject({ method: "POST", url, payload: {} });
      statuses.push(answer.statusCode);
    }
    assert.equal(statuses.at(-1), 429, url);
  }
});

test("sends the browser a content security policy", async () => {
  const response = await clinic.app.inject("/api/health");
  assert.match(String(response.headers["content-security-policy"]), /default-src 'self'/);
});
