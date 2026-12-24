import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config.ts";

test("uses safe defaults when nothing is set", () => {
  const config = loadConfig({});
  assert.equal(config.host, "127.0.0.1");
  assert.equal(config.appUrl, "http://localhost:3000");
});

test("refuses a port that is not a number", () => {
  assert.throws(() => loadConfig({ PORT: "abc" }), /PORT/);
});
