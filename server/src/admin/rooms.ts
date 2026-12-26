import { type Static, Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import type { Db } from "../db/pool.ts";
import { AppError, isUniqueViolation, notFound } from "../errors.ts";
import { Id, IdParams, RoomView } from "../schemas.ts";

const RoomInput = Type.Object({
  name: Type.String({ minLength: 1, maxLength: 60, pattern: "\\S" }),
  active: Type.Boolean(),
});

async function saveRoom(db: Db, id: number | null, input: Static<typeof RoomInput>) {
  const values = [input.name.trim(), input.active];
  const query =
    id === null
      ? db.query<{ id: number }>(
          "INSERT INTO rooms (name, active) VALUES ($1, $2) RETURNING id",
          values,
        )
      : db.query<{ id: number }>(
          "UPDATE rooms SET name = $1, active = $2 WHERE id = $3 RETURNING id",
          [...values, id],
        );
  const saved = await query.catch((error) => {
    if (isUniqueViolation(error, "rooms_name_key")) {
      throw new AppError(409, "name_taken", {
        en: "There is already a room with this name.",
        ro: "Există deja o sală cu acest nume.",
      });
    }
    throw error;
  });
  if (!saved.rows[0]) throw notFound({ en: "This room does not exist.", ro: "Sala nu există." });
  return saved.rows[0];
}

/** Rooms and equipment: anything that only one appointment can use at a time. */
export function adminRoomRoutes(app: App, { pool }: Context) {
  const onRequest = allow("admin");
  const tags = ["Administration"];
  const response = Type.Object({ id: Id });

  app.get(
    "/api/admin/rooms",
    {
      onRequest,
      schema: { tags, summary: "Rooms and equipment", response: { 200: Type.Array(RoomView) } },
    },
    async () =>
      (await pool.query<RoomView>("SELECT id, name, active FROM rooms ORDER BY name")).rows,
  );

  app.post(
    "/api/admin/rooms",
    {
      onRequest,
      schema: { tags, summary: "Add a room", body: RoomInput, response: { 201: response } },
    },
    async (request, reply) => reply.code(201).send(await saveRoom(pool, null, request.body)),
  );

  app.put(
    "/api/admin/rooms/:id",
    {
      onRequest,
      schema: {
        tags,
        summary: "Rename a room, or stop using it",
        params: IdParams,
        body: RoomInput,
        response: { 200: response },
      },
    },
    (request) => saveRoom(pool, request.params.id, request.body),
  );
}
