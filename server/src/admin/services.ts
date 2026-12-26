import { type Static, Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { AppError, isUniqueViolation, notFound } from "../errors.ts";
import { AdminServiceView, Id, IdParams, ProductUse } from "../schemas.ts";

const ServiceInput = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
  nameEn: Type.String({ maxLength: 100, description: "Shown in English. Can be empty." }),
  description: Type.String({ maxLength: 500 }),
  descriptionEn: Type.String({ maxLength: 500 }),
  durationMinutes: Type.Integer({ minimum: 5, maximum: 480 }),
  priceCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }),
  depositCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }),
  breakMinutes: Type.Integer({ minimum: 0, maximum: 120 }),
  roomIds: Type.Array(Id, { maxItems: 50, uniqueItems: true }),
  products: Type.Array(ProductUse, { maxItems: 50 }),
  active: Type.Boolean(),
});

async function listAll(db: Db) {
  const result = await db.query<AdminServiceView>(
    `SELECT id, name, description, active,
            name_en AS "nameEn", description_en AS "descriptionEn",
            duration_minutes AS "durationMinutes", break_minutes AS "breakMinutes",
            price_cents AS "priceCents", deposit_cents AS "depositCents",
            ARRAY(SELECT room_id FROM service_rooms
                  WHERE service_id = services.id ORDER BY room_id) AS "roomIds",
            COALESCE((SELECT json_agg(json_build_object('productId', product_id,
                                                        'quantity', quantity) ORDER BY product_id)
                      FROM service_products WHERE service_id = services.id), '[]') AS products
     FROM services ORDER BY name`,
  );
  return result.rows;
}

async function setRooms(db: Db, serviceId: number, roomIds: number[]) {
  await db.query("DELETE FROM service_rooms WHERE service_id = $1", [serviceId]);
  await db.query(
    `INSERT INTO service_rooms (service_id, room_id)
     SELECT $1, id FROM rooms WHERE id = ANY ($2::int[])`,
    [serviceId, roomIds],
  );
}

async function setProducts(db: Db, serviceId: number, products: Static<typeof ProductUse>[]) {
  await db.query("DELETE FROM service_products WHERE service_id = $1", [serviceId]);
  await db.query(
    `INSERT INTO service_products (service_id, product_id, quantity)
     SELECT $1, p.id, max(chosen.quantity)
     FROM unnest($2::int[], $3::int[]) AS chosen (id, quantity)
     JOIN products p ON p.id = chosen.id GROUP BY p.id`,
    [serviceId, products.map((p) => p.productId), products.map((p) => p.quantity)],
  );
}

function saveService(pool: Pool, id: number | null, input: Static<typeof ServiceInput>) {
  return inTransaction(pool, async (db) => {
    const saved = await writeService(db, id, input);
    await setRooms(db, saved.id, input.roomIds);
    await setProducts(db, saved.id, input.products);
    return saved;
  });
}

async function writeService(db: Db, id: number | null, input: Static<typeof ServiceInput>) {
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
    input.breakMinutes,
  ];
  const query =
    id === null
      ? db.query<{ id: number }>(
          `INSERT INTO services
             (name, name_en, description, description_en,
              duration_minutes, price_cents, deposit_cents, active, break_minutes)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
          values,
        )
      : db.query<{ id: number }>(
          `UPDATE services SET name = $1, name_en = $2, description = $3, description_en = $4,
                  duration_minutes = $5, price_cents = $6, deposit_cents = $7, active = $8,
                  break_minutes = $9
           WHERE id = $10 RETURNING id`,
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
        response: { 200: Type.Array(AdminServiceView) },
      },
    },
    () => listAll(pool),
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
