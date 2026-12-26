import { type Static, Type } from "typebox";

// The largest value of a PostgreSQL integer. Bigger ids would make the query fail.
export const Id = Type.Integer({ minimum: 1, maximum: 2_147_483_647 });
export const IdParams = Type.Object({ id: Id });
export const Instant = Type.String({ format: "date-time" });
export const LocalDate = Type.String({ format: "date" });

export const Language = Type.Union([Type.Literal("en"), Type.Literal("ro")]);

// The clinic writes its texts once. The English versions are optional, and empty when missing.
export const ServiceView = Type.Object({
  id: Id,
  name: Type.String(),
  nameEn: Type.String(),
  description: Type.String(),
  descriptionEn: Type.String(),
  durationMinutes: Type.Integer(),
  priceCents: Type.Integer(),
  depositCents: Type.Integer(),
  active: Type.Boolean(),
});

export const SpecialistView = Type.Object({
  id: Id,
  name: Type.String(),
  title: Type.String(),
  titleEn: Type.String(),
  bio: Type.String(),
  bioEn: Type.String(),
  address: Type.String(),
  active: Type.Boolean(),
  serviceIds: Type.Array(Id),
});

export const AppointmentView = Type.Object({
  id: Id,
  startsAt: Instant,
  endsAt: Instant,
  status: Type.Union([
    Type.Literal("awaiting_payment"),
    Type.Literal("confirmed"),
    Type.Literal("completed"),
    Type.Literal("no_show"),
    Type.Literal("cancelled"),
    Type.Literal("expired"),
  ]),
  priceCents: Type.Integer(),
  depositCents: Type.Integer(),
  holdExpiresAt: Type.Union([Instant, Type.Null()]),
  paymentStatus: Type.Union([
    Type.Literal("pending"),
    Type.Literal("paid"),
    Type.Literal("refund_due"),
    Type.Literal("refunded"),
    Type.Null(),
  ]),
  serviceName: Type.String(),
  serviceNameEn: Type.String(),
  specialistId: Id,
  specialistName: Type.String(),
  address: Type.String(),
  patientId: Id,
  patientName: Type.String(),
  patientEmail: Type.String(),
  patientPhone: Type.Union([Type.String(), Type.Null()]),
});

export const UserView = Type.Object({
  id: Id,
  email: Type.String(),
  fullName: Type.String(),
  role: Type.Union([Type.Literal("patient"), Type.Literal("specialist"), Type.Literal("admin")]),
});

const Time = Type.String({ pattern: "^([01][0-9]|2[0-3]):[0-5][0-9]$" });
export const Shift = Type.Object({
  weekday: Type.Integer({ minimum: 1, maximum: 7, description: "1 = Monday" }),
  start: Time,
  end: Time,
});

export const AdminSpecialistView = Type.Object({
  ...SpecialistView.properties,
  email: Type.String(),
  workingHours: Type.Array(Shift),
});

export const TimeOffView = Type.Object({
  id: Id,
  from: LocalDate,
  to: LocalDate,
  reason: Type.String(),
});

export const PatientView = Type.Object({
  id: Id,
  name: Type.String(),
  email: Type.String(),
  phone: Type.Union([Type.String(), Type.Null()]),
});

// The text is left out on purpose: it can contain a private link.
export const EmailView = Type.Object({
  id: Id,
  kind: Type.String(),
  to: Type.String(),
  subject: Type.String(),
  status: Type.Union([Type.Literal("pending"), Type.Literal("sent"), Type.Literal("failed")]),
  attempts: Type.Integer(),
  lastError: Type.Union([Type.String(), Type.Null()]),
  createdAt: Instant,
});

export const ClinicView = Type.Object({
  name: Type.String(),
  language: Language,
  timeZone: Type.String(),
  currency: Type.String(),
  depositsOnline: Type.Boolean(),
  freeCancellationHours: Type.Integer(),
});

// The same shapes as TypeScript types. The website imports these, so when an answer of the
// API changes, the pages that use it stop compiling.
export type Language = Static<typeof Language>;
export type ServiceView = Static<typeof ServiceView>;
export type SpecialistView = Static<typeof SpecialistView>;
export type AppointmentView = Static<typeof AppointmentView>;
export type UserView = Static<typeof UserView>;
export type Shift = Static<typeof Shift>;
export type AdminSpecialistView = Static<typeof AdminSpecialistView>;
export type TimeOffView = Static<typeof TimeOffView>;
export type PatientView = Static<typeof PatientView>;
export type EmailView = Static<typeof EmailView>;
export type ClinicView = Static<typeof ClinicView>;
