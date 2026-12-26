/**
 * What happens in the made-up clinic: visits, payments, purchases, reviews.
 * It uses the same code as the real buttons, so the numbers in the reports agree.
 */
import type { User } from "./auth/sessions.ts";
import type { Config } from "./config.ts";
import type { Pool } from "./db/pool.ts";
import { AppError } from "./errors.ts";
import { readBill, takePayment, usePackage } from "./money/bill.ts";
import { writeEntry } from "./money/ledger.ts";
import { savePackage, sellPackage } from "./money/packages.ts";
import { type Booking, book, localDate, recordOutcome } from "./scheduling/appointments.ts";
import { findFreeStarts } from "./scheduling/availability.ts";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const DAYS_BEFORE = 35;
const DAYS_AHEAD = 14;

export const PATIENTS = [
  ["Ana", "Rusu"],
  ["Mihai", "Lungu"],
  ["Daria", "Cojocaru"],
  ["Victor", "Popa"],
  ["Sofia", "Balan"],
  ["Ion", "Cebotari"],
  ["Elena", "Moraru"],
  ["Radu", "Stan"],
  ["Maria", "Gutu"],
  ["Andrei", "Sirbu"],
  ["Cristina", "Bodrug"],
  ["Pavel", "Ursu"],
  ["Doina", "Vieru"],
  ["Nicolae", "Codreanu"],
].map(([firstName, lastName], i) => ({
  firstName: firstName!,
  lastName: lastName!,
  email: `${firstName!.toLowerCase()}@example.com`,
  phone: `060 000 0${String(i + 1).padStart(2, "0")}`,
}));

const REVIEWS = [
  [5, "Clear explanations, and the pain is almost gone."],
  [5, ""],
  [4, "Good session. I waited ten minutes."],
  [5, "Very patient with my questions."],
  [4, ""],
  [3, "The room was a little cold."],
] as const;

const RECOMMENDATIONS = [
  "Walk for 20 minutes a day. Repeat the shoulder exercises in the morning and in the evening.",
  "Three sets of ten slow squats, every second day. Stop if the knee hurts.",
  "Drink more water today, and avoid heavy lifting for two days.",
];

/** Rooms, stock, packages, salaries and expenses: whatever a clinic sets up once. */
export async function addSettings(pool: Pool, config: Config, admin: User, now: Date) {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY);
  const service = async (name: string) =>
    (await pool.query<{ id: number }>("SELECT id FROM services WHERE name_en = $1", [name])).rows[0]
      ?.id;
  const massage = await service("Therapeutic massage");
  const recovery = await service("Injury recovery");
  // A visitor of the public demo can rename or remove anything.
  if (!massage || !recovery) return;

  await pool.query(
    `INSERT INTO rooms (name) VALUES ('Studio 1'), ('TECAR') ON CONFLICT (name) DO NOTHING`,
  );
  await pool.query(
    `INSERT INTO service_rooms (service_id, room_id)
     SELECT wanted.service_id, rooms.id
     FROM (VALUES ($1::int, 'Studio 1'), ($2::int, 'TECAR')) AS wanted (service_id, room)
     JOIN rooms ON rooms.name = wanted.room ON CONFLICT DO NOTHING`,
    [massage, recovery],
  );
  await pool.query("UPDATE services SET break_minutes = 10 WHERE id = $1", [massage]);

  await pool.query(
    `WITH bought AS (
       SELECT * FROM (VALUES ('Arnica gel', 'ml', 300, 1600, $1::int, 20),
                             ('Kinesio tape', 'm', 30, 60, $2::int, 1))
         AS list (name, unit, low_at, quantity, service_id, per_visit)),
     added AS (
       INSERT INTO products (name, unit, low_at) SELECT name, unit, low_at FROM bought
       ON CONFLICT (name) DO NOTHING RETURNING id, name),
     used AS (
       INSERT INTO service_products (service_id, product_id, quantity)
       SELECT service_id, added.id, per_visit FROM added JOIN bought USING (name))
     INSERT INTO stock_moves (product_id, change, reason, user_id, created_at)
     SELECT added.id, quantity, 'purchase', $3, $4 FROM added JOIN bought USING (name)`,
    [massage, recovery, admin.id, daysAgo(DAYS_BEFORE + 1)],
  );

  const expenses = [
    ["supplies", 86_000, "Arnica gel, Kinesio tape", 34],
    ["rent", 700_000, "", 30],
    ["marketing", 120_000, "Facebook", 18],
    ["rent", 700_000, "", 2],
  ] as const;
  for (const [category, amountCents, note, days] of expenses) {
    const entry = { kind: "expense", method: "transfer", category, amountCents, note } as const;
    await writeEntry(pool, { ...entry, user: admin }, daysAgo(days));
  }

  await pool.query(
    `UPDATE specialists s SET pay_percent = rate.percent, pay_fixed_cents = rate.fixed
     FROM users u, (VALUES ('elena@clinic.example', 45, 0), ('andrei@clinic.example', 40, 0),
                           ('irina@clinic.example', 0, 20000)) AS rate (email, percent, fixed)
     WHERE u.id = s.user_id AND u.email = rate.email`,
  );

  const relax = { name: "Relax 5", serviceId: massage, visits: 5, priceCents: 200_000 };
  const { id: packageId } = await savePackage(pool, null, {
    ...relax,
    validDays: 180,
    active: true,
  });
  await addPatients(pool);
  const buyer = await pool.query<{ id: number }>(
    `UPDATE patients SET tags = '{back pain}', notes = 'Prefers mornings.'
     WHERE email = 'ana@example.com' RETURNING id`,
  );
  if (buyer.rows[0]) {
    const sale = { patientId: buyer.rows[0].id, packageId, method: "card" } as const;
    await sellPackage(pool, sale, admin, config.timeZone, daysAgo(DAYS_BEFORE));
  }
}

async function addPatients(pool: Pool) {
  for (const p of PATIENTS) {
    await pool.query(
      `INSERT INTO patients (first_name, last_name, email, phone)
       VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [p.firstName, p.lastName, p.email, p.phone],
    );
  }
}

/**
 * Five weeks of history and two weeks ahead. The public demo runs this at every start, so
 * its agenda is never empty: only the days without any made-up visit are filled.
 */
export async function fillAgenda(pool: Pool, config: Config, admin: User, now: Date) {
  const { timeZone } = config;
  const filled = await pool.query<{ day: string }>(
    `SELECT DISTINCT (a.starts_at AT TIME ZONE $1)::date::text AS day
     FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE p.email = ANY ($2)`,
    [timeZone, PATIENTS.map((p) => p.email)],
  );
  const busy = new Set(filled.rows.map((row) => row.day));
  const offers = await pool.query<{ specialistId: number; serviceIds: number[] }>(
    `SELECT s.id AS "specialistId",
            array_agg(o.service_id ORDER BY o.service_id) AS "serviceIds"
     FROM specialists s
     JOIN specialist_services o ON o.specialist_id = s.id
     JOIN services v ON v.id = o.service_id AND v.active
     WHERE s.active GROUP BY s.id ORDER BY s.id`,
  );

  for (let offset = -DAYS_BEFORE; offset <= DAYS_AHEAD; offset++) {
    const date = new Date(now.getTime() + offset * DAY);
    const day = await localDate(pool, date, timeZone);
    if (busy.has(day)) continue;
    // Past visits are booked as if it were still two days before.
    const bookedAt = new Date(Math.min(now.getTime(), date.getTime() - 2 * DAY));
    const number = Math.floor(date.getTime() / DAY);

    for (const [i, { specialistId, serviceIds }] of offers.rows.entries()) {
      for (const [j, position] of [0.1, 0.45, 0.8].entries()) {
        const turn = number * 9 + i * 3 + j;
        if (turn % 4 === 0) continue; // Leave some gaps.
        const serviceId = serviceIds[turn % serviceIds.length]!;
        const request = { serviceId, specialistId, from: day, days: 1 };
        const free = await findFreeStarts(pool, request, { timeZone, now: bookedAt });
        const startsAt = free[Math.floor(free.length * position)];
        if (!startsAt) continue;
        // New faces appear as time passes, like in a real clinic.
        const known = Math.min(PATIENTS.length, 6 + Math.floor((offset + DAYS_BEFORE) / 4));
        const person = PATIENTS[(turn * 5) % known]!;
        const visit = { patient: person, serviceId, specialistId, startsAt };
        await tryToBook(pool, visit, turn % 3 === 0 ? admin : "patient", config, bookedAt);
      }
    }
  }
}

async function tryToBook(
  pool: Pool,
  visit: { patient: (typeof PATIENTS)[number] } & Pick<
    Booking,
    "serviceId" | "specialistId" | "startsAt"
  >,
  by: Booking["by"],
  config: Config,
  now: Date,
) {
  const booking: Booking = {
    ...visit,
    patient: { ...visit.patient, language: "en" },
    askDeposit: false,
    // These people do not exist, so nobody waits for an email.
    quiet: true,
    by,
  };
  if (by !== "patient") {
    const saved = await pool.query<{ id: number }>("SELECT id FROM patients WHERE email = $1", [
      visit.patient.email,
    ]);
    if (saved.rows[0]) booking.patient = { id: saved.rows[0].id };
  }
  try {
    await book(pool, booking, config, now);
  } catch (error) {
    // The patient, or the room, is already taken then. The next one will fit.
    if (!(error instanceof AppError)) throw error;
  }
}

/** Whoever works at the desk notes who came and takes the money. In a demo nobody does. */
export async function finishVisits(pool: Pool, config: Config, desk: User, now: Date) {
  const { timeZone } = config;
  const visits = await pool.query<{ id: number; status: string; endsAt: string }>(
    `SELECT id, status, ends_at AS "endsAt" FROM appointments a
     WHERE status IN ('confirmed', 'completed') AND ends_at < $1
       AND payout_id IS NULL AND patient_package_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM ledger WHERE appointment_id = a.id)
     ORDER BY ends_at`,
    [new Date(now.getTime() - HOUR)],
  );
  for (const { id, status, endsAt } of visits.rows) {
    const at = new Date(endsAt);
    if (status === "confirmed") {
      const outcome = id % 11 === 0 ? "no_show" : "completed";
      await recordOutcome(pool, desk, id, outcome, at);
      if (outcome === "no_show") continue;
    }
    const bill = await readBill(pool, id, await localDate(pool, at, timeZone));
    if (bill.usable[0]) await usePackage(pool, id, bill.usable[0].id, timeZone, at);
    else if (bill.dueCents > 0) {
      const method = id % 3 === 0 ? "card" : "cash";
      await takePayment(pool, id, { amountCents: bill.dueCents, method }, desk, timeZone, at);
    }
    if (id % 4 === 0) {
      await pool.query(
        "UPDATE appointments SET recommendations = $2 WHERE id = $1 AND recommendations = ''",
        [id, RECOMMENDATIONS[(id / 4) % RECOMMENDATIONS.length]],
      );
    }
    if (id % 3 === 0) {
      const [rating, comment] = REVIEWS[(id / 3) % REVIEWS.length]!;
      await pool.query(
        `INSERT INTO reviews (appointment_id, rating, comment, created_at)
         VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
        [id, rating, comment, new Date(Math.min(at.getTime() + 3 * HOUR, now.getTime()))],
      );
    }
  }
  // Somebody also has to go shopping before the shelves are empty.
  await pool.query(
    `INSERT INTO stock_moves (product_id, change, reason, user_id, created_at)
     SELECT p.id, p.low_at * 3, 'purchase', $1, $2
     FROM products p JOIN stock_moves m ON m.product_id = p.id
     WHERE p.active AND p.low_at > 0 GROUP BY p.id HAVING sum(m.change) < p.low_at / 3`,
    [desk.id, now],
  );
}
