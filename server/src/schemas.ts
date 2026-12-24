import { Type } from "typebox";

// The largest value of a PostgreSQL integer. Bigger ids would make the query fail.
export const Id = Type.Integer({ minimum: 1, maximum: 2_147_483_647 });
export const IdParams = Type.Object({ id: Id });
export const Instant = Type.String({ format: "date-time" });
export const LocalDate = Type.String({ format: "date" });

export const ServiceView = Type.Object({
  id: Id,
  name: Type.String(),
  description: Type.String(),
  durationMinutes: Type.Integer(),
  priceCents: Type.Integer(),
  depositCents: Type.Integer(),
  active: Type.Boolean(),
});

export const SpecialistView = Type.Object({
  id: Id,
  name: Type.String(),
  title: Type.String(),
  bio: Type.String(),
  active: Type.Boolean(),
  serviceIds: Type.Array(Id),
});
