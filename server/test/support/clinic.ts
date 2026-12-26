import { randomInt } from "node:crypto";
import { buildApp, type Context } from "../../src/app.ts";
import { createSession } from "../../src/auth/sessions.ts";
import { loadConfig } from "../../src/config.ts";
import type { Email } from "../../src/email/outbox.ts";
import { createTestDatabase } from "./database.ts";

/** Monday, 1 March 2027, 08:00 in Chisinau (UTC+2). Tests always start at this moment. */
export const MONDAY_8AM = "2027-03-01T06:00:00.000Z";

/** A running app with an empty database and a clock the test controls. */
export async function openClinic(overrides: Partial<Context> = {}) {
  const database = await createTestDatabase();
  const clock = { now: new Date(MONDAY_8AM) };
  const mailbox = { broken: false, received: [] as Email[] };
  const ctx: Context = {
    config: loadConfig({}),
    pool: database.pool,
    mailer: {
      async send(email) {
        if (mailbox.broken) throw new Error("mail server is down");
        mailbox.received.push(email);
      },
    },
    payments: null,
    now: () => clock.now,
    ...overrides,
  };
  const app = await buildApp(ctx);

  return {
    app,
    ctx,
    clock,
    mailbox,
    pool: database.pool,
    close: async () => {
      await app.close();
      await database.drop();
    },
  };
}

export type Clinic = Awaited<ReturnType<typeof openClinic>>;

async function insertId(clinic: Clinic, sql: string, values: unknown[]): Promise<number> {
  const result = await clinic.pool.query<{ id: number }>(`${sql} RETURNING id`, values);
  return result.rows[0]!.id;
}

export function addService(
  clinic: Clinic,
  service: { name: string; minutes?: number; price?: number; deposit?: number; active?: boolean },
) {
  return insertId(
    clinic,
    `INSERT INTO services (name, duration_minutes, price_cents, deposit_cents, active)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      service.name,
      service.minutes ?? 60,
      service.price ?? 30_000,
      service.deposit ?? 0,
      service.active ?? true,
    ],
  );
}

/** Adds a specialist who works Monday to Friday, 09:00-12:00 and 13:00-17:00. */
export async function addSpecialist(
  clinic: Clinic,
  specialist: { name: string; serviceIds: number[]; active?: boolean },
) {
  const userId = await insertId(
    clinic,
    "INSERT INTO users (email, full_name, role) VALUES ($1, $2, 'specialist')",
    [`${specialist.name.toLowerCase()}@clinic.test`, specialist.name],
  );
  const id = await insertId(
    clinic,
    "INSERT INTO specialists (user_id, title, active) VALUES ($1, 'Physiotherapist', $2)",
    [userId, specialist.active ?? true],
  );
  await clinic.pool.query("INSERT INTO specialist_services SELECT $1, unnest($2::int[])", [
    id,
    specialist.serviceIds,
  ]);
  await clinic.pool.query(
    `INSERT INTO working_hours (specialist_id, weekday, start_time, end_time)
     SELECT $1, day, hours.start_time, hours.end_time
     FROM generate_series(1, 5) AS day,
          (VALUES (time '09:00', time '12:00'), (time '13:00', time '17:00'))
            AS hours (start_time, end_time)`,
    [id],
  );
  return id;
}

/** Signs in without the login form. Returns the headers to send with a request. */
export async function signInAs(clinic: Clinic, userId: number) {
  const token = await createSession(clinic.pool, userId, clinic.clock.now);
  return { cookie: `session=${token}` };
}

/** Adds a colleague who works at the desk or runs the clinic. */
export function addUser(clinic: Clinic, name: string, role: "reception" | "admin" = "admin") {
  return insertId(clinic, "INSERT INTO users (email, full_name, role) VALUES ($1, $2, $3)", [
    `${name.toLowerCase()}@clinic.test`,
    name,
    role,
  ]);
}

export function addPatient(clinic: Clinic, name: string) {
  return insertId(
    clinic,
    "INSERT INTO patients (first_name, last_name, email, phone) VALUES ($1, 'Rusu', $2, $3)",
    [name, `${name.toLowerCase()}@example.com`, "060000000"],
  );
}

/** The limit against abuse counts per address. It has its own test, and should not stop others. */
export const anyAddress = () => `10.0.${randomInt(256)}.${randomInt(256)}`;

/** Books on the website, the way a visitor does. */
export function bookOnline(
  clinic: Clinic,
  name: string,
  booking: { serviceId: number; specialistId: number; startsAt: string; note?: string },
  language = "en",
) {
  return clinic.app.inject({
    method: "POST",
    url: "/api/bookings",
    headers: { "accept-language": language },
    remoteAddress: anyAddress(),
    payload: {
      ...booking,
      consent: true,
      patient: {
        firstName: name,
        lastName: "Rusu",
        email: `${name.toLowerCase()}@example.com`,
        phone: "060 000 000",
      },
    },
  });
}

export async function userOfSpecialist(clinic: Clinic, specialistId: number): Promise<number> {
  const result = await clinic.pool.query("SELECT user_id FROM specialists WHERE id = $1", [
    specialistId,
  ]);
  return result.rows[0].user_id;
}

/** Sends a request as the given user, or as a visitor when the user is null. */
export async function send(
  clinic: Clinic,
  userId: number | null,
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE",
  url: string,
  payload?: object,
) {
  const headers = userId === null ? {} : await signInAs(clinic, userId);
  return clinic.app.inject({ method, url, payload, headers });
}
