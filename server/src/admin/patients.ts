import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { atReception } from "../auth/guards.ts";
import { AppError, isUniqueViolation } from "../errors.ts";
import { Id, PatientInput, PatientView } from "../schemas.ts";

export function adminPatientRoutes(app: App, { pool, now }: Context) {
  const tags = ["Reception"];

  app.get(
    "/api/admin/patients",
    {
      onRequest: atReception,
      schema: {
        tags,
        summary: "Find patients by name, email or phone",
        querystring: Type.Object({ search: Type.String({ minLength: 2, maxLength: 100 }) }),
        response: { 200: Type.Array(PatientView) },
      },
    },
    async (request) => {
      // strpos looks for the exact text, so % and _ have no special meaning here.
      const result = await pool.query<PatientView>(
        `SELECT id, btrim(first_name || ' ' || last_name) AS name, email, phone FROM patients
         WHERE strpos(lower(concat_ws(' ', first_name, last_name, email, phone)), lower($1)) > 0
         ORDER BY first_name, last_name LIMIT 10`,
        [request.query.search.trim()],
      );
      return result.rows;
    },
  );

  app.post(
    "/api/admin/patients",
    {
      onRequest: atReception,
      schema: {
        tags,
        summary: "Add a patient who called or came in person",
        body: PatientInput,
        response: { 201: Type.Object({ id: Id }) },
      },
    },
    async (request, reply) => {
      const { firstName, lastName, email, phone } = request.body;
      const added = await pool
        .query<{ id: number }>(
          `INSERT INTO patients (first_name, last_name, email, phone, created_at)
           VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [firstName.trim(), lastName.trim(), email?.trim() ?? null, phone.trim(), now()],
        )
        .catch((error) => {
          if (isUniqueViolation(error, "patients_same_person")) throw samePerson();
          throw error;
        });
      return reply.code(201).send(added.rows[0]!);
    },
  );
}

const samePerson = () =>
  new AppError(409, "patient_exists", {
    en: "There is already a patient with this name and email.",
    ro: "Există deja un pacient cu acest nume și email.",
  });
