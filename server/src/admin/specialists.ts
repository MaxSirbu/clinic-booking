import { type Static, Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import { sendPasswordLink } from "../auth/password-links.ts";
import { type Db, inTransaction } from "../db/pool.ts";
import { AppError, isUniqueViolation, notFound } from "../errors.ts";
import { AdminSpecialistView, Id, IdParams, Shift } from "../schemas.ts";

export const SpecialistProfile = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
  title: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
  titleEn: Type.String({ maxLength: 100, description: "Shown in English. Can be empty." }),
  bio: Type.String({ maxLength: 1000 }),
  bioEn: Type.String({ maxLength: 1000 }),
  address: Type.String({ maxLength: 200, description: "Where patients come. Can be empty." }),
  active: Type.Boolean(),
  serviceIds: Type.Array(Id, { maxItems: 100, uniqueItems: true }),
});

async function listAll(db: Db) {
  const result = await db.query<AdminSpecialistView>(
    `SELECT s.id, u.full_name AS name, u.email, s.address, s.active,
            s.title, s.title_en AS "titleEn", s.bio, s.bio_en AS "bioEn",
            ARRAY(SELECT service_id FROM specialist_services
                  WHERE specialist_id = s.id ORDER BY service_id) AS "serviceIds",
            COALESCE(
              (SELECT json_agg(json_build_object(
                        'weekday', weekday,
                        'start', to_char(start_time, 'HH24:MI'),
                        'end', to_char(end_time, 'HH24:MI'))
                      ORDER BY weekday, start_time)
               FROM working_hours WHERE specialist_id = s.id), '[]') AS "workingHours"
     FROM specialists s JOIN users u ON u.id = s.user_id
     ORDER BY u.full_name`,
  );
  return result.rows;
}

async function setServices(db: Db, specialistId: number, serviceIds: number[]) {
  await db.query("DELETE FROM specialist_services WHERE specialist_id = $1", [specialistId]);
  await db.query(
    `INSERT INTO specialist_services (specialist_id, service_id)
     SELECT $1, id FROM services WHERE id = ANY ($2::int[])`,
    [specialistId, serviceIds],
  );
}

type NewSpecialist = Static<typeof SpecialistProfile> & { email: string };

export async function insertSpecialist(db: Db, person: NewSpecialist) {
  const user = await db.query<{ id: number }>(
    "INSERT INTO users (email, full_name, role) VALUES ($1, $2, 'specialist') RETURNING id",
    [person.email.trim(), person.name.trim()],
  );
  const userId = user.rows[0]!.id;
  const specialist = await db.query<{ id: number }>(
    `INSERT INTO specialists (user_id, title, title_en, bio, bio_en, address, active)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [
      userId,
      person.title.trim(),
      person.titleEn.trim(),
      person.bio.trim(),
      person.bioEn.trim(),
      person.address.trim(),
      person.active,
    ],
  );
  const id = specialist.rows[0]!.id;
  await setServices(db, id, person.serviceIds);
  return { id, userId };
}

/** "HH:MM" strings sort in time order, so they can be compared as they are. */
function checkShifts(shifts: Shift[]) {
  const sorted = shifts.toSorted((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
  sorted.forEach((shift, i) => {
    if (shift.end <= shift.start) {
      throw new AppError(400, "bad_hours", {
        en: "The end of a shift must be after its start.",
        ro: "Sfârșitul programului trebuie să fie după început.",
      });
    }
    const previous = sorted[i - 1];
    if (previous?.weekday === shift.weekday && shift.start < previous.end) {
      throw new AppError(400, "bad_hours", {
        en: "Two shifts on the same day overlap.",
        ro: "Două intervale din aceeași zi se suprapun.",
      });
    }
  });
}

export async function saveWorkingHours(db: Db, specialistId: number, shifts: Shift[]) {
  checkShifts(shifts);
  await db.query("DELETE FROM working_hours WHERE specialist_id = $1", [specialistId]);
  await db.query(
    `INSERT INTO working_hours (specialist_id, weekday, start_time, end_time)
     SELECT $1, * FROM unnest($2::smallint[], $3::time[], $4::time[])`,
    [
      specialistId,
      shifts.map((s) => s.weekday),
      shifts.map((s) => s.start),
      shifts.map((s) => s.end),
    ],
  );
}

export function adminSpecialistRoutes(app: App, { config, pool, now }: Context) {
  const onRequest = allow("admin");
  const tags = ["Administration"];

  app.get(
    "/api/admin/specialists",
    {
      onRequest,
      schema: {
        tags,
        summary: "All specialists, with email and working hours",
        response: { 200: Type.Array(AdminSpecialistView) },
      },
    },
    () => listAll(pool),
  );

  app.post(
    "/api/admin/specialists",
    {
      onRequest,
      schema: {
        tags,
        summary: "Add a specialist and invite them by email to choose a password",
        body: Type.Object({
          ...SpecialistProfile.properties,
          email: Type.String({ format: "email", maxLength: 254 }),
        }),
        response: { 201: Type.Object({ id: Id }) },
      },
    },
    async (request, reply) => {
      const { name, email } = request.body;
      const id = await inTransaction(pool, async (db) => {
        const added = await insertSpecialist(db, request.body);
        const account = {
          id: added.userId,
          email: email.trim(),
          fullName: name.trim(),
          language: null,
        };
        await sendPasswordLink(db, account, "invited", config, now());
        return added.id;
      }).catch((error) => {
        if (isUniqueViolation(error, "users_email_unique")) {
          throw new AppError(409, "email_taken", {
            en: "There is already an account with this email.",
            ro: "Există deja un cont cu acest email.",
          });
        }
        throw error;
      });
      return reply.code(201).send({ id });
    },
  );

  app.put(
    "/api/admin/specialists/:id",
    {
      onRequest,
      schema: {
        tags,
        summary: "Change a specialist's profile and services",
        params: IdParams,
        body: SpecialistProfile,
        response: { 200: Type.Object({ id: Id }) },
      },
    },
    async (request) => {
      const { id } = request.params;
      const { name, title, titleEn, bio, bioEn, address, active, serviceIds } = request.body;
      await inTransaction(pool, async (db) => {
        const updated = await db.query<{ userId: number }>(
          `UPDATE specialists SET title = $2, title_en = $3, bio = $4, bio_en = $5,
                  address = $6, active = $7
           WHERE id = $1 RETURNING user_id AS "userId"`,
          [id, title.trim(), titleEn.trim(), bio.trim(), bioEn.trim(), address.trim(), active],
        );
        if (!updated.rows[0])
          throw notFound({ en: "This specialist does not exist.", ro: "Specialistul nu există." });
        await db.query("UPDATE users SET full_name = $2 WHERE id = $1", [
          updated.rows[0].userId,
          name.trim(),
        ]);
        await setServices(db, id, serviceIds);
      });
      return { id };
    },
  );

  app.put(
    "/api/admin/specialists/:id/working-hours",
    {
      onRequest,
      schema: {
        tags,
        summary: "Replace the weekly schedule",
        description: "Appointments that were already booked stay as they are.",
        params: IdParams,
        body: Type.Array(Shift, { maxItems: 50 }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await inTransaction(pool, async (db) => {
        const found = await db.query("SELECT 1 FROM specialists WHERE id = $1 FOR NO KEY UPDATE", [
          request.params.id,
        ]);
        if (found.rowCount === 0)
          throw notFound({ en: "This specialist does not exist.", ro: "Specialistul nu există." });
        await saveWorkingHours(db, request.params.id, request.body);
      });
      return reply.code(204).send(null);
    },
  );
}
