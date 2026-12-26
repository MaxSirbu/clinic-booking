/**
 * Fills an empty database with a made-up clinic, so there is something to look at.
 * Nobody in here is a real person.
 */
import { hashPassword } from "./auth/passwords.ts";
import type { User } from "./auth/sessions.ts";
import { loadConfig } from "./config.ts";
import { migrate } from "./db/migrate.ts";
import { createPool, type Db } from "./db/pool.ts";
import { AppError } from "./errors.ts";
import { book, recordOutcome } from "./scheduling/appointments.ts";
import { findFreeStarts } from "./scheduling/availability.ts";

const DEMO_PASSWORD = "clinica-demo-2027";
const DAY = 24 * 60 * 60_000;

const ADDRESS = "str. Exemplului 12";
const RECEPTION = { email: "admin@clinic.example", name: "Natalia Vrabie" };

const SERVICES = [
  {
    name: "Consultație inițială",
    nameEn: "First consultation",
    description: "Discuție, evaluare și un plan de tratament.",
    descriptionEn: "A talk, an assessment and a treatment plan.",
    minutes: 30,
    price: 300,
    deposit: 0,
  },
  {
    name: "Ședință de kinetoterapie",
    nameEn: "Physiotherapy session",
    description: "Exerciții ghidate, adaptate stării dumneavoastră.",
    descriptionEn: "Guided exercises, adapted to your condition.",
    minutes: 50,
    price: 400,
    deposit: 100,
  },
  {
    name: "Masaj terapeutic",
    nameEn: "Therapeutic massage",
    description: "Pentru spate, gât și umeri tensionați.",
    descriptionEn: "For a tense back, neck and shoulders.",
    minutes: 50,
    price: 450,
    deposit: 100,
  },
  {
    name: "Recuperare după accidentări",
    nameEn: "Injury recovery",
    description: "Program pas cu pas, după entorse, fracturi sau operații.",
    descriptionEn: "A step-by-step programme after sprains, fractures or surgery.",
    minutes: 60,
    price: 500,
    deposit: 150,
  },
];

const SPECIALISTS = [
  {
    name: "Elena Ciobanu",
    email: "elena@clinic.example",
    title: "Medic de reabilitare",
    titleEn: "Rehabilitation doctor",
    bio: "Face evaluarea și urmărește recuperarea după accidentări.",
    bioEn: "Does the assessment and follows the recovery after injuries.",
    services: [0, 3],
    shifts: [["09:00", "14:00"]],
  },
  {
    name: "Andrei Munteanu",
    email: "andrei@clinic.example",
    title: "Kinetoterapeut",
    titleEn: "Physiotherapist",
    bio: "Lucrează cu dureri de spate, genunchi și umeri.",
    bioEn: "Works with back, knee and shoulder pain.",
    services: [0, 1, 3],
    shifts: [
      ["09:00", "13:00"],
      ["14:00", "18:00"],
    ],
  },
  {
    name: "Irina Rotaru",
    email: "irina@clinic.example",
    title: "Terapeut maseur",
    titleEn: "Massage therapist",
    bio: "Masaj terapeutic și relaxare musculară.",
    bioEn: "Therapeutic massage and muscle relaxation.",
    services: [2],
    shifts: [["11:00", "19:00"]],
  },
];

const PATIENTS = [
  ["Ana", "Rusu"],
  ["Mihai", "Lungu"],
  ["Daria", "Cojocaru"],
  ["Victor", "Popa"],
  ["Sofia", "Balan"],
] as const;

const config = loadConfig();
if (config.production && process.env.ALLOW_DEMO_DATA !== "yes") {
  throw new Error("This would add accounts with a public password. Set ALLOW_DEMO_DATA=yes.");
}

const pool = createPool(config.databaseUrl);
await migrate(pool);
const existing = await pool.query("SELECT 1 FROM users LIMIT 1");
if (existing.rowCount === 0) {
  await seed();
  console.log(`Demo data added. Every account uses the password ${DEMO_PASSWORD}`);
} else {
  await addMissingTexts();
  console.log("The database already has accounts, so none were added.");
}
await pool.end();

async function insert(db: Db, sql: string, values: unknown[]): Promise<number> {
  const result = await db.query<{ id: number }>(`${sql} RETURNING id`, values);
  return result.rows[0]!.id;
}

async function seed() {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const addUser = (email: string, name: string, role: string) =>
    insert(
      pool,
      "INSERT INTO users (email, full_name, role, password_hash) VALUES ($1, $2, $3, $4)",
      [email, name, role, passwordHash],
    );

  const adminId = await addUser(RECEPTION.email, RECEPTION.name, "admin");
  const admin: User = { id: adminId, email: "", fullName: "", role: "admin" };

  const patientIds: number[] = [];
  for (const [i, [firstName, lastName]] of PATIENTS.entries()) {
    patientIds.push(
      await insert(
        pool,
        "INSERT INTO patients (first_name, last_name, email, phone) VALUES ($1, $2, $3, $4)",
        [firstName, lastName, `${firstName.toLowerCase()}@example.com`, `060 000 00${i + 1}`],
      ),
    );
  }

  const serviceIds: number[] = [];
  for (const { name, description, minutes, price, deposit } of SERVICES) {
    serviceIds.push(
      await insert(
        pool,
        `INSERT INTO services (name, description, duration_minutes, price_cents, deposit_cents)
         VALUES ($1, $2, $3, $4, $5)`,
        [name, description, minutes, price * 100, deposit * 100],
      ),
    );
  }

  const offers: { specialistId: number; serviceIds: number[] }[] = [];
  for (const person of SPECIALISTS) {
    const userId = await addUser(person.email, person.name, "specialist");
    const specialistId = await insert(
      pool,
      "INSERT INTO specialists (user_id, title, bio) VALUES ($1, $2, $3)",
      [userId, person.title, person.bio],
    );
    const offered = person.services.map((index) => serviceIds[index]!);
    await pool.query("INSERT INTO specialist_services SELECT $1, unnest($2::int[])", [
      specialistId,
      offered,
    ]);
    for (const [start, end] of person.shifts) {
      await pool.query(
        `INSERT INTO working_hours (specialist_id, weekday, start_time, end_time)
         SELECT $1, day, $2, $3 FROM generate_series(1, 5) AS day`,
        [specialistId, start, end],
      );
    }
    offers.push({ specialistId, serviceIds: offered });
  }

  await addMissingTexts();
  await addAppointments(admin, patientIds, offers);
  // These people do not exist, so nobody waits for their emails.
  await pool.query("DELETE FROM emails");
}

/**
 * The public demo keeps its database when a new version is published. What newer versions
 * brought is filled in here, without touching what a visitor has changed.
 */
async function addMissingTexts() {
  for (const { name, nameEn, descriptionEn } of SERVICES) {
    await pool.query(
      `UPDATE services SET name_en = $2, description_en = $3
       WHERE name = $1 AND name_en = '' AND description_en = ''`,
      [name, nameEn, descriptionEn],
    );
  }
  for (const { email, titleEn, bioEn } of SPECIALISTS) {
    await pool.query(
      `UPDATE specialists
       SET title_en = $2, bio_en = $3, address = COALESCE(NULLIF(address, ''), $4)
       WHERE user_id = (SELECT id FROM users WHERE email = $1) AND title_en = '' AND bio_en = ''`,
      [email, titleEn, bioEn, ADDRESS],
    );
  }
  await pool.query("UPDATE users SET full_name = $2 WHERE email = $1 AND full_name = 'Recepție'", [
    RECEPTION.email,
    RECEPTION.name,
  ]);
}

/** A week of history and two weeks ahead, booked with the same code patients use. */
async function addAppointments(
  admin: User,
  patientIds: number[],
  offers: { specialistId: number; serviceIds: number[] }[],
) {
  const now = new Date();
  let turn = 0;

  for (let offset = -7; offset <= 14; offset++) {
    const day = new Date(now.getTime() + offset * DAY).toISOString().slice(0, 10);
    // Past appointments are booked as if it were still the day before.
    const bookedAt = new Date(Math.min(now.getTime(), Date.parse(day) - DAY));

    for (const offer of offers) {
      for (const position of [0.1, 0.45, 0.8]) {
        turn += 1;
        if (turn % 4 === 0) continue; // Leave some gaps.
        const serviceId = offer.serviceIds[turn % offer.serviceIds.length]!;
        const request = { serviceId, specialistId: offer.specialistId, from: day, days: 1 };
        const free = await findFreeStarts(pool, request, {
          timeZone: config.timeZone,
          now: bookedAt,
        });
        const startsAt = free[Math.floor(free.length * position)];
        const patientId = patientIds[turn % patientIds.length]!;
        if (!startsAt) continue;

        try {
          const { id, endsAt } = await book(
            pool,
            {
              patient: { id: patientId },
              serviceId,
              specialistId: offer.specialistId,
              startsAt,
              askDeposit: false,
              by: admin,
            },
            config,
            bookedAt,
          );
          if (Date.parse(endsAt) < now.getTime()) {
            await recordOutcome(pool, admin, id, turn % 9 === 0 ? "no_show" : "completed", now);
          }
        } catch (error) {
          // The patient is already with another specialist then. The next one will fit.
          if (!(error instanceof AppError)) throw error;
        }
      }
    }
  }
}
