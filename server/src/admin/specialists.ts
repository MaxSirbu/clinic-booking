import { type Static, Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import { sendPasswordLink } from "../auth/password-links.ts";
import { type Db, inTransaction } from "../db/pool.ts";
import { AppError, isUniqueViolation, notFound } from "../errors.ts";
import { Id, IdParams, SpecialistView } from "../schemas.ts";

const Profile = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
  title: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
  bio: Type.String({ maxLength: 1000 }),
  active: Type.Boolean(),
  serviceIds: Type.Array(Id, { maxItems: 100, uniqueItems: true }),
});

const Time = Type.String({ pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" });
const Shift = Type.Object({
  weekday: Type.Integer({ minimum: 1, maximum: 7, description: "1 = Monday" }),
  start: Time,
  end: Time,
});
type Shift = Static<typeof Shift>;

const AdminSpecialistView = Type.Object({
  ...SpecialistView.properties,
  email: Type.String(),
  workingHours: Type.Array(Shift),
});

async function listAll(db: Db) {
  const result = await db.query<Static<typeof AdminSpecialistView>>(
    `SELECT s.id, u.full_name AS name, u.email, s.title, s.bio, s.active,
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

/** "HH:MM" strings sort in time order, so they can be compared as they are. */
function checkShifts(shifts: Shift[]) {
  const sorted = shifts.toSorted((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
  sorted.forEach((shift, i) => {
    if (shift.end <= shift.start) {
      throw new AppError(400, "bad_hours", "Sfârșitul programului trebuie să fie după început.");
    }
    const previous = sorted[i - 1];
    if (previous?.weekday === shift.weekday && shift.start < previous.end) {
      throw new AppError(400, "bad_hours", "Două intervale din aceeași zi se suprapun.");
    }
  });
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
          ...Profile.properties,
          email: Type.String({ format: "email", maxLength: 254 }),
        }),
        response: { 201: Type.Object({ id: Id }) },
      },
    },
    async (request, reply) => {
      const { name, email, title, bio, active, serviceIds } = request.body;
      const id = await inTransaction(pool, async (db) => {
        const user = await db.query<{ id: number }>(
          "INSERT INTO users (email, full_name, role) VALUES ($1, $2, 'specialist') RETURNING id",
          [email.trim(), name.trim()],
        );
        const specialist = await db.query<{ id: number }>(
          `INSERT INTO specialists (user_id, title, bio, active)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [user.rows[0]!.id, title.trim(), bio.trim(), active],
        );
        await setServices(db, specialist.rows[0]!.id, serviceIds);
        const account = { id: user.rows[0]!.id, email: email.trim(), fullName: name.trim() };
        await sendPasswordLink(db, account, "invited", config, now());
        return specialist.rows[0]!.id;
      }).catch((error) => {
        if (isUniqueViolation(error, "users_email_unique")) {
          throw new AppError(409, "email_taken", "Există deja un cont cu acest email.");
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
        body: Profile,
        response: { 200: Type.Object({ id: Id }) },
      },
    },
    async (request) => {
      const { id } = request.params;
      const { name, title, bio, active, serviceIds } = request.body;
      await inTransaction(pool, async (db) => {
        const updated = await db.query<{ userId: number }>(
          `UPDATE specialists SET title = $2, bio = $3, active = $4
           WHERE id = $1 RETURNING user_id AS "userId"`,
          [id, title.trim(), bio.trim(), active],
        );
        if (!updated.rows[0]) throw notFound("Specialistul nu există.");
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
      const shifts = request.body;
      checkShifts(shifts);
      await inTransaction(pool, async (db) => {
        const found = await db.query("SELECT 1 FROM specialists WHERE id = $1 FOR NO KEY UPDATE", [
          request.params.id,
        ]);
        if (found.rowCount === 0) throw notFound("Specialistul nu există.");
        await db.query("DELETE FROM working_hours WHERE specialist_id = $1", [request.params.id]);
        await db.query(
          `INSERT INTO working_hours (specialist_id, weekday, start_time, end_time)
           SELECT $1, * FROM unnest($2::smallint[], $3::time[], $4::time[])`,
          [
            request.params.id,
            shifts.map((s) => s.weekday),
            shifts.map((s) => s.start),
            shifts.map((s) => s.end),
          ],
        );
      });
      return reply.code(204).send(null);
    },
  );
}
