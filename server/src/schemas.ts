import { type Static, Type } from "typebox";

// The largest value of a PostgreSQL integer. Bigger ids would make the query fail.
export const Id = Type.Integer({ minimum: 1, maximum: 2_147_483_647 });
export const IdParams = Type.Object({ id: Id });
export const Instant = Type.String({ format: "date-time" });
export const LocalDate = Type.String({ format: "date" });

/** An amount in the smallest unit: 100 for 1 leu. */
export const Money = Type.Integer({ minimum: 1, maximum: 100_000_000 });

export const Language = Type.Union([Type.Literal("en"), Type.Literal("ro")]);

export const Email = Type.String({ format: "email", maxLength: 254 });
export const Phone = Type.String({ pattern: "^\\+?[0-9][0-9 ()-]{4,18}[0-9]$" });
const PersonName = Type.String({ minLength: 1, maxLength: 60, pattern: "\\S" });

/** For the reception. Someone who calls may have no email. */
export const PatientInput = Type.Object({
  firstName: PersonName,
  lastName: PersonName,
  email: Type.Union([Email, Type.Null()]),
  phone: Phone,
});

export const PatientUpdate = Type.Object({
  ...PatientInput.properties,
  notes: Type.String({ maxLength: 5000 }),
  tags: Type.Array(Type.String({ minLength: 1, maxLength: 40 }), { maxItems: 20 }),
});

/** What a patient writes when booking. There is no account behind it. */
export const PatientDetails = Type.Object({
  firstName: PersonName,
  lastName: PersonName,
  email: Email,
  phone: Phone,
});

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

export const ProductUse = Type.Object({
  productId: Id,
  quantity: Type.Integer({ minimum: 1, maximum: 10_000 }),
});

/** What the administrator also sees about a service. */
export const AdminServiceView = Type.Object({
  ...ServiceView.properties,
  breakMinutes: Type.Integer({ description: "Kept free after every appointment" }),
  roomIds: Type.Array(Id, { description: "Where it can take place. Empty means anywhere." }),
  products: Type.Array(ProductUse, { description: "What one visit uses up" }),
});

export const RoomView = Type.Object({ id: Id, name: Type.String(), active: Type.Boolean() });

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
  rating: Type.Union([Type.Number(), Type.Null()], { description: "The average, from 1 to 5" }),
  reviews: Type.Integer(),
});

export const ReviewInput = Type.Object({
  rating: Type.Integer({ minimum: 1, maximum: 5 }),
  comment: Type.String({ maxLength: 2000 }),
});

// What the patient sees with the link from the email. Their own email and phone are left out,
// because links get forwarded.
export const BookingView = Type.Object({
  key: Type.String({ format: "uuid" }),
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
  discountCents: Type.Integer(),
  depositCents: Type.Integer(),
  holdExpiresAt: Type.Union([Instant, Type.Null()]),
  paymentStatus: Type.Union([
    Type.Literal("pending"),
    Type.Literal("paid"),
    Type.Literal("refund_due"),
    Type.Literal("refunded"),
    Type.Null(),
  ]),
  serviceId: Id,
  serviceName: Type.String(),
  serviceNameEn: Type.String(),
  specialistId: Id,
  specialistName: Type.String(),
  address: Type.String(),
  patientName: Type.String(),
  patientNote: Type.String(),
  recommendations: Type.String({ description: "Written by the specialist after the visit" }),
  review: Type.Union([ReviewInput, Type.Null()]),
});

/** The same appointment, for the people who work at the clinic. */
export const AppointmentView = Type.Object({
  ...BookingView.properties,
  id: Id,
  source: Type.Union([Type.Literal("online"), Type.Literal("reception")]),
  patientId: Id,
  patientEmail: Type.Union([Type.String(), Type.Null()]),
  patientPhone: Type.Union([Type.String(), Type.Null()]),
  roomName: Type.Union([Type.String(), Type.Null()]),
});

/** One line in the history of an appointment. */
export const AppointmentChange = Type.Object({
  kind: Type.Union([
    Type.Literal("booked"),
    Type.Literal("paid"),
    Type.Literal("moved"),
    Type.Literal("cancelled"),
    Type.Literal("expired"),
    Type.Literal("completed"),
    Type.Literal("no_show"),
  ]),
  actor: Type.Union([Type.Literal("patient"), Type.Literal("staff"), Type.Literal("system")]),
  userName: Type.Union([Type.String(), Type.Null()]),
  oldStartsAt: Type.Union([Instant, Type.Null()]),
  oldSpecialistName: Type.Union([Type.String(), Type.Null()]),
  createdAt: Instant,
});

export const FreeTimes = Type.Object({
  times: Type.Array(
    Type.Object({
      startsAt: Instant,
      specialistIds: Type.Array(Id, { description: "Who is free then, the least busy first" }),
    }),
  ),
});

export const WaitingView = Type.Object({
  id: Id,
  patientId: Id,
  patientName: Type.String(),
  patientPhone: Type.Union([Type.String(), Type.Null()]),
  serviceName: Type.String(),
  serviceNameEn: Type.String(),
  specialistName: Type.Union([Type.String(), Type.Null()]),
  from: LocalDate,
  to: LocalDate,
  createdAt: Instant,
  notifiedAt: Type.Union([Instant, Type.Null()]),
});

export const UserView = Type.Object({
  id: Id,
  email: Type.String(),
  fullName: Type.String(),
  role: Type.Union([Type.Literal("specialist"), Type.Literal("reception"), Type.Literal("admin")]),
});

export const TeamMember = Type.Object({
  ...UserView.properties,
  invited: Type.Boolean({ description: "Has not chosen a password yet" }),
  disabled: Type.Boolean(),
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

/** One line in the list of patients. */
export const PatientRow = Type.Object({
  id: Id,
  name: Type.String(),
  email: Type.Union([Type.String(), Type.Null()]),
  phone: Type.Union([Type.String(), Type.Null()]),
  tags: Type.Array(Type.String()),
  visits: Type.Integer(),
  noShows: Type.Integer(),
  lastVisit: Type.Union([Instant, Type.Null()]),
});
export const PatientList = Type.Object({
  total: Type.Integer(),
  patients: Type.Array(PatientRow),
  tags: Type.Array(Type.String(), { description: "Every tag in use" }),
});

/** How money changes hands at the clinic. */
export const DeskMethod = Type.Enum(["cash", "card", "transfer"]);
/** What can be written in the accounts by hand. The rest comes from visits and salaries. */
export const ManualCategory = Type.Enum(["rent", "supplies", "marketing", "taxes", "other"]);

export const LedgerEntry = Type.Object({
  id: Id,
  kind: Type.Enum(["income", "expense"]),
  category: Type.Enum([
    "visit",
    "deposit",
    "refund",
    "package",
    "salary",
    "rent",
    "supplies",
    "marketing",
    "taxes",
    "other",
  ]),
  method: Type.Enum(["cash", "card", "transfer", "online"]),
  amountCents: Type.Integer(),
  note: Type.String(),
  appointmentId: Type.Union([Id, Type.Null()]),
  patientName: Type.Union([Type.String(), Type.Null()]),
  specialistName: Type.Union([Type.String(), Type.Null()]),
  userName: Type.Union([Type.String(), Type.Null()]),
  happenedAt: Instant,
  voided: Type.Boolean({ description: "Crossed out as a mistake, so it does not count" }),
});

const Totals = { incomeCents: Type.Integer(), expenseCents: Type.Integer() };
export const LedgerReport = Type.Object({
  ...Totals,
  byMethod: Type.Array(Type.Object({ method: LedgerEntry.properties.method, ...Totals })),
  byCategory: Type.Array(Type.Object({ category: LedgerEntry.properties.category, ...Totals })),
  entries: Type.Array(LedgerEntry),
});

export const PackageInput = Type.Object({
  name: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
  serviceId: Id,
  visits: Type.Integer({ minimum: 2, maximum: 100 }),
  priceCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }),
  validDays: Type.Integer({ minimum: 1, maximum: 1095 }),
  active: Type.Boolean(),
});
export const PackageView = Type.Object({
  id: Id,
  ...PackageInput.properties,
  serviceName: Type.String(),
  serviceNameEn: Type.String(),
});

/** A package that somebody bought. */
export const PatientPackage = Type.Object({
  id: Id,
  name: Type.String(),
  serviceId: Id,
  visits: Type.Integer(),
  used: Type.Integer(),
  priceCents: Type.Integer(),
  soldAt: Instant,
  expiresOn: LocalDate,
});

export const BillView = Type.Object({
  priceCents: Type.Integer(),
  discountCents: Type.Integer(),
  paidCents: Type.Integer(),
  dueCents: Type.Integer(),
  package: Type.Union([PatientPackage, Type.Null()], { description: "What pays for the visit" }),
  usable: Type.Array(PatientPackage, { description: "Packages that could pay for it" }),
  entries: Type.Array(LedgerEntry),
});

export const PayrollRow = Type.Object({
  specialistId: Id,
  name: Type.String(),
  percent: Type.Integer(),
  fixedCents: Type.Integer(),
  visits: Type.Integer({
    description: "Completed visits that were not paid to the specialist yet",
  }),
  valueCents: Type.Integer(),
  earnedCents: Type.Integer(),
});

export const PatientCard = Type.Object({
  id: Id,
  firstName: Type.String(),
  lastName: Type.String(),
  email: Type.Union([Type.String(), Type.Null()]),
  phone: Type.Union([Type.String(), Type.Null()]),
  notes: Type.String(),
  tags: Type.Array(Type.String()),
  createdAt: Instant,
  appointments: Type.Array(AppointmentView),
  packages: Type.Array(PatientPackage),
});

export const ReviewView = Type.Object({
  ...ReviewInput.properties,
  appointmentId: Id,
  patientName: Type.String(),
  specialistName: Type.String(),
  createdAt: Instant,
});

export const ProductView = Type.Object({
  id: Id,
  name: Type.String(),
  unit: Type.String(),
  left: Type.Integer(),
  lowAt: Type.Integer(),
  active: Type.Boolean(),
});

export const StockMove = Type.Object({
  id: Id,
  change: Type.Integer(),
  reason: Type.Enum(["purchase", "visit", "correction"]),
  note: Type.String(),
  appointmentId: Type.Union([Id, Type.Null()]),
  userName: Type.Union([Type.String(), Type.Null()]),
  createdAt: Instant,
});

export const ReportView = Type.Object({
  completed: Type.Integer(),
  noShows: Type.Integer(),
  cancelled: Type.Integer(),
  confirmed: Type.Integer({ description: "Visits that are still to come" }),
  averageCents: Type.Integer({ description: "The average price of a completed visit" }),
  newPatients: Type.Integer(),
  returningPatients: Type.Integer(),
  bookedOnline: Type.Integer(),
  bookedAtReception: Type.Integer(),
  step: Type.Enum(["day", "week", "month"]),
  steps: Type.Array(
    Type.Object({
      from: LocalDate,
      to: LocalDate,
      visits: Type.Integer(),
      incomeCents: Type.Integer({ description: "Income minus refunds" }),
    }),
  ),
  services: Type.Array(
    Type.Object({
      name: Type.String(),
      nameEn: Type.String(),
      visits: Type.Integer(),
      valueCents: Type.Integer(),
    }),
  ),
  specialists: Type.Array(
    Type.Object({
      name: Type.String(),
      visits: Type.Integer(),
      valueCents: Type.Integer(),
      busyPercent: Type.Integer({ description: "Booked time out of the working hours" }),
    }),
  ),
});

/** What whoever treats a patient has to know. */
export const VisitHistory = Type.Object({
  notes: Type.String(),
  tags: Type.Array(Type.String()),
  visits: Type.Array(
    Type.Object({
      id: Id,
      startsAt: Instant,
      serviceName: Type.String(),
      serviceNameEn: Type.String(),
      specialistName: Type.String(),
      recommendations: Type.String(),
    }),
  ),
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
  sendsEmails: Type.Boolean(),
  demo: Type.Boolean({
    description: "Anyone can sign in here, so nobody should give real details",
  }),
});

// The same shapes as TypeScript types. The website imports these, so when an answer of the
// API changes, the pages that use it stop compiling.
export type Language = Static<typeof Language>;
export type ServiceView = Static<typeof ServiceView>;
export type AdminServiceView = Static<typeof AdminServiceView>;
export type RoomView = Static<typeof RoomView>;
export type SpecialistView = Static<typeof SpecialistView>;
export type AppointmentChange = Static<typeof AppointmentChange>;
export type FreeTimes = Static<typeof FreeTimes>;
export type WaitingView = Static<typeof WaitingView>;
export type PatientDetails = Static<typeof PatientDetails>;
export type BookingView = Static<typeof BookingView>;
export type AppointmentView = Static<typeof AppointmentView>;
export type UserView = Static<typeof UserView>;
export type Shift = Static<typeof Shift>;
export type AdminSpecialistView = Static<typeof AdminSpecialistView>;
export type TimeOffView = Static<typeof TimeOffView>;
export type PatientUpdate = Static<typeof PatientUpdate>;
export type PatientRow = Static<typeof PatientRow>;
export type PatientList = Static<typeof PatientList>;
export type PatientCard = Static<typeof PatientCard>;
export type ReviewView = Static<typeof ReviewView>;
export type ProductView = Static<typeof ProductView>;
export type StockMove = Static<typeof StockMove>;
export type ReportView = Static<typeof ReportView>;
export type TeamMember = Static<typeof TeamMember>;
export type LedgerEntry = Static<typeof LedgerEntry>;
export type LedgerReport = Static<typeof LedgerReport>;
export type PackageInput = Static<typeof PackageInput>;
export type PackageView = Static<typeof PackageView>;
export type PatientPackage = Static<typeof PatientPackage>;
export type BillView = Static<typeof BillView>;
export type PayrollRow = Static<typeof PayrollRow>;
export type VisitHistory = Static<typeof VisitHistory>;
export type EmailView = Static<typeof EmailView>;
export type ClinicView = Static<typeof ClinicView>;
