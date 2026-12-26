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
    database.pool.query("INSERT INTO users (email, full_name, role) VALUES ($1, 'Ana', 'admin')", [
      email,
    ]);
  await add("ana@example.com");
  await assert.rejects(add("Ana@Example.com"), /users_email_unique/);
});

test("patients who had an account keep their appointments", async () => {
  const old = await createTestDatabase("009_languages.sql");
  try {
    await old.pool.query(`
      INSERT INTO users (email, full_name, phone, role) VALUES
        ('elena@clinic.test', 'Elena', NULL, 'specialist'),
        ('ana@example.com', 'Ana Maria Rusu', '060000000', 'patient');
      INSERT INTO specialists (user_id, title) VALUES (1, 'Doctor');
      INSERT INTO services (name, duration_minutes, price_cents) VALUES ('Massage', 60, 100);
      INSERT INTO appointments (patient_id, specialist_id, service_id, starts_at, ends_at, status,
                                price_cents, deposit_cents, created_at, cancelled_at, cancelled_by)
      VALUES (2, 1, 1, '2027-03-02 08:00Z', '2027-03-02 09:00Z', 'cancelled',
              100, 0, now(), now(), 2);`);
    await migrate(old.pool);

    const moved = await old.pool.query(
      `SELECT p.first_name, p.last_name, p.email, p.phone
       FROM appointments a JOIN patients p ON p.id = a.patient_id`,
    );
    assert.deepEqual(moved.rows, [
      { first_name: "Ana", last_name: "Maria Rusu", email: "ana@example.com", phone: "060000000" },
    ]);
    const accounts = await old.pool.query("SELECT email, role FROM users");
    assert.deepEqual(accounts.rows, [{ email: "elena@clinic.test", role: "specialist" }]);
    const added = await old.pool.query(
      `INSERT INTO patients (first_name, last_name, phone) VALUES ('Ion', '', '1') RETURNING id`,
    );
    assert.equal(added.rows[0].id, 3);
  } finally {
    await old.drop();
  }
});
