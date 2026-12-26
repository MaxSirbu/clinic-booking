import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { migrate } from "../src/db/migrate.ts";
import { inTransaction } from "../src/db/pool.ts";
import { createTestDatabase } from "./support/database.ts";

let database: Awaited<ReturnType<typeof createTestDatabase>>;
before(async () => {
  database = await createTestDatabase();
});
after(() => database.drop());

test("does nothing when every migration was already applied", async () => {
  assert.deepEqual(await migrate(database.pool), []);
});

test("saves nothing when a step of a transaction fails", async () => {
  await assert.rejects(
    inTransaction(database.pool, async (db) => {
      await db.query(
        "INSERT INTO services (name, duration_minutes, price_cents) VALUES ('Massage', 50, 100)",
      );
      throw new Error("stop");
    }),
    /stop/,
  );
  const left = await database.pool.query("SELECT 1 FROM services");
  assert.equal(left.rowCount, 0);
});

test("treats the same email in different case as a duplicate", async () => {
  const add = (email: string) =>
    database.pool.query("INSERT INTO users (email, full_name) VALUES ($1, 'Ana')", [email]);
  await add("ana@example.com");
  await assert.rejects(add("Ana@Example.com"), /users_email_unique/);
});
