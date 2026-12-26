import { type Static, Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, signedIn } from "../auth/guards.ts";
import type { User } from "../auth/sessions.ts";
import { type Db, inTransaction } from "../db/pool.ts";
import { AppError, isUniqueViolation, notFound } from "../errors.ts";
import { writeEntry } from "../money/ledger.ts";
import { DeskMethod, Id, IdParams, Money, ProductView, StockMove } from "../schemas.ts";

const ProductInput = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
  unit: Type.String({ minLength: 1, maxLength: 20, pattern: "\\S" }),
  lowAt: Type.Integer({ minimum: 0, maximum: 1_000_000 }),
  active: Type.Boolean(),
});

/**
 * Makes the stock agree with an appointment: a completed visit used its products, any other
 * did not. Only the difference is written, so changing the outcome back and forth is safe.
 */
export async function countProducts(
  db: Db,
  appointmentId: number,
  completed: boolean,
  user: User,
  now: Date,
) {
  await db.query(
    `WITH wanted AS (
       SELECT sp.product_id, -sp.quantity AS change
       FROM appointments a JOIN service_products sp ON sp.service_id = a.service_id
       WHERE a.id = $1 AND $2),
     written AS (
       SELECT product_id, sum(change)::int AS change FROM stock_moves
       WHERE appointment_id = $1 GROUP BY product_id)
     INSERT INTO stock_moves (product_id, change, reason, appointment_id, user_id, created_at)
     SELECT product_id, COALESCE(wanted.change, 0) - COALESCE(written.change, 0), 'visit', $1, $3, $4
     FROM wanted FULL JOIN written USING (product_id)
     WHERE COALESCE(wanted.change, 0) <> COALESCE(written.change, 0)`,
    [appointmentId, completed, user.id, now],
  );
}

async function saveProduct(db: Db, id: number | null, input: Static<typeof ProductInput>) {
  const values = [input.name.trim(), input.unit.trim(), input.lowAt, input.active];
  const query =
    id === null
      ? db.query<{ id: number }>(
          "INSERT INTO products (name, unit, low_at, active) VALUES ($1, $2, $3, $4) RETURNING id",
          values,
        )
      : db.query<{ id: number }>(
          `UPDATE products SET name = $1, unit = $2, low_at = $3, active = $4
           WHERE id = $5 RETURNING id`,
          [...values, id],
        );
  const saved = await query.catch((error) => {
    if (isUniqueViolation(error, "products_name_key")) {
      throw new AppError(409, "name_taken", {
        en: "There is already a product with this name.",
        ro: "Există deja un produs cu acest nume.",
      });
    }
    throw error;
  });
  if (!saved.rows[0]) throw noProduct();
  return saved.rows[0];
}

const noProduct = () => notFound({ en: "This product does not exist.", ro: "Produsul nu există." });

export function stockRoutes(app: App, { pool, now }: Context) {
  const onRequest = allow("admin");
  const tags = ["Stock"];
  const saved = Type.Object({ id: Id });

  app.get(
    "/api/admin/products",
    {
      onRequest,
      schema: {
        tags,
        summary: "Products and how much is left",
        response: { 200: Type.Array(ProductView) },
      },
    },
    async () => {
      const result = await pool.query<ProductView>(
        `SELECT p.id, p.name, p.unit, p.low_at AS "lowAt", p.active,
                COALESCE((SELECT sum(change) FROM stock_moves WHERE product_id = p.id), 0)::int AS left
         FROM products p ORDER BY p.name`,
      );
      return result.rows;
    },
  );

  app.post(
    "/api/admin/products",
    {
      onRequest,
      schema: { tags, summary: "Add a product", body: ProductInput, response: { 201: saved } },
    },
    async (request, reply) => reply.code(201).send(await saveProduct(pool, null, request.body)),
  );

  app.put(
    "/api/admin/products/:id",
    {
      onRequest,
      schema: {
        tags,
        summary: "Change a product",
        params: IdParams,
        body: ProductInput,
        response: { 200: saved },
      },
    },
    (request) => saveProduct(pool, request.params.id, request.body),
  );

  app.get(
    "/api/admin/products/:id/moves",
    {
      onRequest,
      schema: {
        tags,
        summary: "The last 100 times the stock changed",
        params: IdParams,
        response: { 200: Type.Array(StockMove) },
      },
    },
    async (request) => {
      const result = await pool.query<StockMove>(
        `SELECT m.id, m.change, m.reason, m.note, m.created_at AS "createdAt",
                m.appointment_id AS "appointmentId", u.full_name AS "userName"
         FROM stock_moves m LEFT JOIN users u ON u.id = m.user_id
         WHERE m.product_id = $1 ORDER BY m.id DESC LIMIT 100`,
        [request.params.id],
      );
      return result.rows;
    },
  );

  app.post(
    "/api/admin/products/:id/purchases",
    {
      onRequest,
      schema: {
        tags,
        summary: "Write down something that was bought",
        description: "With a cost, the expense goes in the accounts too.",
        params: IdParams,
        body: Type.Object({
          quantity: Type.Integer({ minimum: 1, maximum: 1_000_000 }),
          cost: Type.Union([Type.Object({ amountCents: Money, method: DeskMethod }), Type.Null()]),
        }),
        response: { 201: saved },
      },
    },
    async (request, reply) => {
      const user = signedIn(request);
      const { quantity, cost } = request.body;
      const added = await inTransaction(pool, async (db) => {
        const move = await db.query<{ id: number; name: string }>(
          `INSERT INTO stock_moves (product_id, change, reason, user_id, created_at)
           SELECT id, $2, 'purchase', $3, $4 FROM products WHERE id = $1
           RETURNING id, (SELECT name FROM products WHERE id = $1) AS name`,
          [request.params.id, quantity, user.id, now()],
        );
        if (!move.rows[0]) throw noProduct();
        const { id, name } = move.rows[0];
        if (cost) {
          const entry = { ...cost, note: `${name}, ${quantity}`, user };
          await writeEntry(db, { kind: "expense", category: "supplies", ...entry }, now());
        }
        return { id };
      });
      return reply.code(201).send(added);
    },
  );

  app.post(
    "/api/admin/products/:id/count",
    {
      onRequest,
      schema: {
        tags,
        summary: "Correct the stock after counting what is really there",
        params: IdParams,
        body: Type.Object({
          left: Type.Integer({ minimum: 0, maximum: 1_000_000 }),
          note: Type.String({ maxLength: 200 }),
        }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      const { left, note } = request.body;
      await inTransaction(pool, async (db) => {
        const found = await db.query("SELECT 1 FROM products WHERE id = $1 FOR UPDATE", [
          request.params.id,
        ]);
        if (found.rowCount === 0) throw noProduct();
        await db.query(
          `INSERT INTO stock_moves (product_id, change, reason, user_id, note, created_at)
           SELECT $1, $2 - left_now, 'correction', $3, $4, $5
           FROM (SELECT COALESCE(sum(change), 0)::int AS left_now
                 FROM stock_moves WHERE product_id = $1) AS stock
           WHERE left_now <> $2`,
          [request.params.id, left, signedIn(request).id, note.trim(), now()],
        );
      });
      return reply.code(204).send(null);
    },
  );
}
