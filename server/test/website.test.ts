import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { type Clinic, openClinic } from "./support/clinic.ts";

let clinic: Clinic;
let folder: string;

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "clinic-website-"));
  await mkdir(join(folder, "assets"));
  await writeFile(join(folder, "index.html"), "<title>Site</title>");
  await writeFile(join(folder, "assets", "app-1a2b.js"), "// code");
  clinic = await openClinic({ websiteFolder: folder });
});
after(async () => {
  await clinic.close();
  await rm(folder, { recursive: true });
});

test("every page address opens the website", async () => {
  for (const url of ["/", "/appointments/12", "/new-password"]) {
    const page = await clinic.app.inject(url);
    assert.equal(page.statusCode, 200, url);
    assert.match(page.body, /<title>Site/);
    assert.equal(page.headers["cache-control"], "no-cache");
  }
});

test("browsers keep the files whose names change with every version", async () => {
  const file = await clinic.app.inject("/assets/app-1a2b.js");
  assert.match(String(file.headers["cache-control"]), /immutable/);
});

test("an unknown API address is an error, not a page", async () => {
  const response = await clinic.app.inject("/api/nothing");
  assert.equal(response.statusCode, 404);
  assert.equal(response.json().code, "not_found");
});

test("does not hand out files from outside the website", async () => {
  const response = await clinic.app.inject("/..%2f..%2fpackage.json");
  assert.doesNotMatch(response.body, /workspaces/);
});
