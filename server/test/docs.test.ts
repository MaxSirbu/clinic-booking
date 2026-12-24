import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { type Clinic, openClinic } from "./support/clinic.ts";

let clinic: Clinic;
before(async () => {
  clinic = await openClinic();
});
after(() => clinic.close());

test("documents every route with a summary and a group", async () => {
  const { paths } = (await clinic.app.inject("/api/docs/json")).json();
  assert.ok(Object.keys(paths).length >= 15);
  for (const [path, methods] of Object.entries<Record<string, object>>(paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      assert.ok("summary" in operation && "tags" in operation, `${method} ${path}`);
    }
  }
});

test("opens the documentation page", async () => {
  const page = await clinic.app.inject("/api/docs/");
  assert.equal(page.statusCode, 200);
  assert.match(String(page.headers["content-type"]), /text\/html/);
});
