import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, atReception, signedIn } from "../auth/guards.ts";
import { writeCsv } from "../csv.ts";
import { AppError, isUniqueViolation } from "../errors.ts";
import { packagesOf } from "../money/packages.ts";
import { findAppointmentFor, listForPatient } from "../scheduling/appointments.ts";
import {
  Id,
  IdParams,
  PatientCard,
  PatientInput,
  PatientList,
  PatientUpdate,
  VisitHistory,
} from "../schemas.ts";
import {
  addPatient,
  erasePatient,
  findCard,
  listPatients,
  PATIENTS_PER_PAGE,
  readHistory,
  updatePatient,
} from "./patients.ts";

export function patientRoutes(app: App, { pool, now }: Context) {
  const tags = ["Patients"];

  app.get(
    "/api/admin/patients",
    {
      onRequest: atReception,
      schema: {
        tags,
        summary: "Find patients by name, email, phone or tag",
        description: `At most ${PATIENTS_PER_PAGE} at a time.`,
        querystring: Type.Object({
          search: Type.String({ maxLength: 100, default: "" }),
          tag: Type.Optional(Type.String({ maxLength: 40 })),
          offset: Type.Integer({ minimum: 0, maximum: 1_000_000, default: 0 }),
        }),
        response: { 200: PatientList },
      },
    },
    (request) => listPatients(pool, request.query),
  );

  app.get(
    "/api/admin/patients.csv",
    {
      onRequest: allow("admin"),
      schema: {
        tags,
        summary: "All patients, for a spreadsheet",
        response: { 200: Type.String() },
      },
    },
    async (_request, reply) => {
      const { patients } = await listPatients(pool, { search: "", offset: 0, limit: null });
      const file = writeCsv([
        ["name", "email", "phone", "tags", "visits", "no-shows", "last visit"],
        ...patients.map((p) => [
          p.name,
          p.email,
          p.phone,
          p.tags.join("; "),
          p.visits,
          p.noShows,
          p.lastVisit && new Date(p.lastVisit).toISOString().slice(0, 10),
        ]),
      ]);
      return reply
        .type("text/csv; charset=utf-8")
        .header("content-disposition", 'attachment; filename="patients.csv"')
        .send(file);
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
      const id = await addPatient(pool, request.body, now()).catch(explainSamePerson);
      return reply.code(201).send({ id });
    },
  );

  app.get(
    "/api/admin/patients/:id",
    {
      onRequest: atReception,
      schema: {
        tags,
        summary: "The card of a patient, with every appointment",
        params: IdParams,
        response: { 200: PatientCard },
      },
    },
    async (request) => {
      const { id } = request.params;
      return {
        ...(await findCard(pool, id)),
        appointments: await listForPatient(pool, id),
        packages: await packagesOf(pool, id),
      };
    },
  );

  app.put(
    "/api/admin/patients/:id",
    {
      onRequest: atReception,
      schema: {
        tags,
        summary: "Change the details, notes and tags of a patient",
        params: IdParams,
        body: PatientUpdate,
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await updatePatient(pool, request.params.id, request.body).catch(explainSamePerson);
      return reply.code(204).send(null);
    },
  );

  app.post(
    "/api/admin/patients/:id/erase",
    {
      onRequest: allow("admin"),
      schema: {
        tags,
        summary: "Forget a patient who asked for it",
        description:
          "Removes the name, contacts, notes and messages. The visits stay without a name, " +
          "because the accounts of the clinic need them. This cannot be undone.",
        params: IdParams,
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await erasePatient(pool, request.params.id, now());
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/api/appointments/:id/patient",
    {
      onRequest: allow(),
      schema: {
        tags: ["Appointments"],
        summary: "What the clinic knows about the patient of an appointment",
        description: "For whoever treats the patient: the notes and the earlier visits.",
        params: IdParams,
        response: { 200: VisitHistory },
      },
    },
    async (request) => {
      const appointment = await findAppointmentFor(pool, signedIn(request), request.params.id);
      return readHistory(pool, appointment);
    },
  );

  app.put(
    "/api/appointments/:id/recommendations",
    {
      onRequest: allow(),
      schema: {
        tags: ["Appointments"],
        summary: "Write the recommendations the patient reads after the visit",
        params: IdParams,
        body: Type.Object({ text: Type.String({ maxLength: 5000 }) }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      const { id } = await findAppointmentFor(pool, signedIn(request), request.params.id);
      await pool.query("UPDATE appointments SET recommendations = $2 WHERE id = $1", [
        id,
        request.body.text.trim(),
      ]);
      return reply.code(204).send(null);
    },
  );
}

function explainSamePerson(error: unknown): never {
  if (!isUniqueViolation(error, "patients_same_person")) throw error;
  throw new AppError(409, "patient_exists", {
    en: "There is already a patient with this name and email.",
    ro: "Există deja un pacient cu acest nume și email.",
  });
}
