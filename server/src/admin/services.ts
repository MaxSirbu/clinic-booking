import { type Static, Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import { listServices } from "../catalog/queries.ts";
import type { Db } from "../db/pool.ts";
import { AppError, isUniqueViolation, notFound } from "../errors.ts";
import { Id, IdParams, ServiceView } from "../schemas.ts";

const ServiceInput = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
  description: Type.String({ maxLength: 500 }),
  durationMinutes: Type.Integer({ minimum: 5, maximum: 480 }),
  priceCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }),
  depositCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }),
  active: Type.Boolean(),
});

async function saveService(db: Db, id: number | null, input: Static<typeof ServiceInput>) {
  if (input.depositCents > input.priceCents) {
    throw new AppError(400, "deposit_too_big", "Avansul nu poate depăși prețul.");
  }
  const values = [
    input.name.trim(),
    input.description.trim(),
    input.durationMinutes,
    input.priceCents,
    input.depositCents,
    input.active,
  ];
  const query =
    id === null
      ? db.query<{ id: number }>(
          `INSERT INTO services
             (name, description, duration_minutes, price_cents, deposit_cents, active)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
          values,
        )
      : db.query<{ id: number }>(
          `UPDATE services SET name = $1, description = $2, duration_minutes = $3,
                  price_cents = $4, deposit_cents = $5, active = $6
           WHERE id = $7 RETURNING id`,
          [...values, id],
        );
  const saved = await query.catch((error) => {
    if (isUniqueViolation(error, "services_name_key")) {
      throw new AppError(409, "name_taken", "Există deja un serviciu cu acest nume.");
    }
    throw error;
  });
  if (!saved.rows[0]) throw notFound("Serviciul nu există.");
  return saved.rows[0];
}

export function adminServiceRoutes(app: App, { pool }: Context) {
  const onRequest = allow("admin");
  const tags = ["Administration"];

  app.get(
    "/api/admin/services",
    {
      onRequest,
      schema: {
        tags,
        summary: "All services, retired ones included",
        response: { 200: Type.Array(ServiceView) },
      },
    },
    () => listServices(pool, { includeInactive: true }),
  );

  app.post(
    "/api/admin/services",
    {
      onRequest,
      schema: {
        tags,
        summary: "Add a service",
        body: ServiceInput,
        response: { 201: Type.Object({ id: Id }) },
      },
    },
    async (request, reply) => reply.code(201).send(await saveService(pool, null, request.body)),
  );

  app.put(
    "/api/admin/services/:id",
    {
      onRequest,
      schema: {
        tags,
        summary: "Change a service",
        params: IdParams,
        body: ServiceInput,
        response: { 200: Type.Object({ id: Id }) },
      },
    },
    (request) => saveService(pool, request.params.id, request.body),
  );
}
