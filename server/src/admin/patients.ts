import { type Static, Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import { Id } from "../schemas.ts";

const PatientView = Type.Object({
  id: Id,
  name: Type.String(),
  email: Type.String(),
  phone: Type.Union([Type.String(), Type.Null()]),
});

export function adminPatientRoutes(app: App, { pool }: Context) {
  app.get(
    "/api/admin/patients",
    {
      onRequest: allow("admin"),
      schema: {
        tags: ["Administration"],
        summary: "Find patients by name, email or phone",
        querystring: Type.Object({ search: Type.String({ minLength: 2, maxLength: 100 }) }),
        response: { 200: Type.Array(PatientView) },
      },
    },
    async (request) => {
      // strpos looks for the exact text, so % and _ have no special meaning here.
      const result = await pool.query<Static<typeof PatientView>>(
        `SELECT id, full_name AS name, email, phone FROM users
         WHERE role = 'patient'
           AND strpos(lower(concat_ws(' ', full_name, email, phone)), lower($1)) > 0
         ORDER BY full_name LIMIT 10`,
        [request.query.search.trim()],
      );
      return result.rows;
    },
  );
}
