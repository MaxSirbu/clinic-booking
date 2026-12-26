import { type Static, Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import { listServices } from "../catalog/queries.ts";
import type { Db } from "../db/pool.ts";
import { AppError, isUniqueViolation, notFound } from "../errors.ts";
import { Id, IdParams, ServiceView } from "../schemas.ts";

const ServiceInput = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
  nameEn: Type.String({ maxLength: 100, description: "Shown in English. Can be empty." }),
  description: Type.String({ maxLength: 500 }),
  descriptionEn: Type.String({ maxLength: 500 }),
  durationMinutes: Type.Integer({ minimum: 5, maximum: 480 }),
  priceCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }),
  depositCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }),
  active: Type.Boolean(),
});

async function saveService(db: Db, id: number | null, input: Static<typeof ServiceInput>) {
  if (input.depositCents > input.priceCents) {
    throw new AppError(400, "deposit_too_big", {
      en: "The deposit cannot be bigger than the price.",
      ro: "Avansul nu poate depăși prețul.",
    });
  }
  const values = [
    input.name.trim(),
    input.nameEn.trim(),
    input.description.trim(),
    input.descriptionEn.trim(),
    input.durationMinutes,
    input.priceCents,
    input.depositCents,
    input.active,
  ];
  const query =
    id === null
      ? db.query<{ id: number }>(
          `INSERT INTO services
             (name, name_en, description, description_en,
              duration_minutes, price_cents, deposit_cents, active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
          values,
        )
      : db.query<{ id: number }>(
          `UPDATE services SET name = $1, name_en = $2, description = $3, description_en = $4,
                  duration_minutes = $5, price_cents = $6, deposit_cents = $7, active = $8
           WHERE id = $9 RETURNING id`,
          [...values, id],
        );
  const saved = await query.catch((error) => {
    if (isUniqueViolation(error, "services_name_key")) {
      throw new AppError(409, "name_taken", {
        en: "There is already a service with this name.",
        ro: "Există deja un serviciu cu acest nume.",
      });
    }
    throw error;
  });
  if (!saved.rows[0])
    throw notFound({ en: "This service does not exist.", ro: "Serviciul nu există." });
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
