import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, atReception, signedIn } from "../auth/guards.ts";
import { writeCsv } from "../csv.ts";
import { findAppointmentFor, localDate } from "../scheduling/appointments.ts";
import {
  BillView,
  DeskMethod,
  Id,
  IdParams,
  LedgerReport,
  LocalDate,
  ManualCategory,
  Money,
  PackageInput,
  PackageView,
  PayrollRow,
} from "../schemas.ts";
import { giveBack, readBill, setDiscount, takePayment, usePackage } from "./bill.ts";
import { readLedger, voidEntry, writeEntry } from "./ledger.ts";
import { listPackages, savePackage, sellPackage } from "./packages.ts";
import { paySalary, readPayroll, setRate } from "./payroll.ts";

const Payment = Type.Object({ amountCents: Money, method: DeskMethod });
const Period = Type.Object({ from: LocalDate, to: LocalDate });

/** What the reception does with money: one visit or one package at a time. */
export function billRoutes(app: App, { config, pool, now }: Context) {
  const { timeZone } = config;
  const onRequest = atReception;
  const tags = ["Reception"];
  const response = { 200: BillView };

  app.get(
    "/api/appointments/:id/bill",
    {
      onRequest,
      schema: { tags, summary: "What a visit costs and what was paid", params: IdParams, response },
    },
    async (request) => {
      const { id } = await findAppointmentFor(pool, signedIn(request), request.params.id);
      return readBill(pool, id, await localDate(pool, now(), timeZone));
    },
  );

  app.post(
    "/api/appointments/:id/bill/payments",
    {
      onRequest,
      schema: {
        tags,
        summary: "Take a payment at the desk",
        params: IdParams,
        body: Payment,
        response,
      },
    },
    async (request) => {
      const user = signedIn(request);
      const { id } = await findAppointmentFor(pool, user, request.params.id);
      return takePayment(pool, id, request.body, user, timeZone, now());
    },
  );

  app.post(
    "/api/appointments/:id/bill/refunds",
    {
      onRequest,
      schema: {
        tags,
        summary: "Give money back at the desk",
        params: IdParams,
        body: Payment,
        response,
      },
    },
    async (request) => {
      const user = signedIn(request);
      const { id } = await findAppointmentFor(pool, user, request.params.id);
      return giveBack(pool, id, request.body, user, timeZone, now());
    },
  );

  app.put(
    "/api/appointments/:id/bill/discount",
    {
      onRequest,
      schema: {
        tags,
        summary: "Give a discount for one visit",
        params: IdParams,
        body: Type.Object({ discountCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }) }),
        response,
      },
    },
    async (request) => {
      const { id } = await findAppointmentFor(pool, signedIn(request), request.params.id);
      return setDiscount(pool, id, request.body.discountCents, timeZone, now());
    },
  );

  app.put(
    "/api/appointments/:id/bill/package",
    {
      onRequest,
      schema: {
        tags,
        summary: "Pay for a visit with a package, or stop doing so",
        params: IdParams,
        body: Type.Object({ patientPackageId: Type.Union([Id, Type.Null()]) }),
        response,
      },
    },
    async (request) => {
      const { id } = await findAppointmentFor(pool, signedIn(request), request.params.id);
      return usePackage(pool, id, request.body.patientPackageId, timeZone, now());
    },
  );

  app.get(
    "/api/admin/packages",
    {
      onRequest,
      schema: { tags, summary: "Packages on offer", response: { 200: Type.Array(PackageView) } },
    },
    () => listPackages(pool),
  );

  app.post(
    "/api/admin/patients/:id/packages",
    {
      onRequest,
      schema: {
        tags,
        summary: "Sell a package to a patient",
        params: IdParams,
        body: Type.Object({ packageId: Id, method: DeskMethod }),
        response: { 201: Type.Object({ id: Id }) },
      },
    },
    async (request, reply) => {
      const sale = { patientId: request.params.id, ...request.body };
      const sold = await sellPackage(pool, sale, signedIn(request), timeZone, now());
      return reply.code(201).send(sold);
    },
  );
}

/** The accounts of the clinic. Only for whoever runs it. */
export function financeRoutes(app: App, { config, pool, now }: Context) {
  const { timeZone } = config;
  const onRequest = allow("admin");
  const tags = ["Money"];
  const saved = Type.Object({ id: Id });

  app.post(
    "/api/admin/packages",
    {
      onRequest,
      schema: { tags, summary: "Add a package", body: PackageInput, response: { 201: saved } },
    },
    async (request, reply) => reply.code(201).send(await savePackage(pool, null, request.body)),
  );

  app.put(
    "/api/admin/packages/:id",
    {
      onRequest,
      schema: {
        tags,
        summary: "Change a package. Those already sold stay as they were.",
        params: IdParams,
        body: PackageInput,
        response: { 200: saved },
      },
    },
    (request) => savePackage(pool, request.params.id, request.body),
  );

  app.get(
    "/api/admin/ledger",
    {
      onRequest,
      schema: {
        tags,
        summary: "Income and expenses of a period",
        querystring: Period,
        response: { 200: LedgerReport },
      },
    },
    (request) => readLedger(pool, request.query, timeZone),
  );

  app.get(
    "/api/admin/ledger.csv",
    {
      onRequest,
      schema: {
        tags,
        summary: "The same, for a spreadsheet",
        querystring: Period,
        response: { 200: Type.String() },
      },
    },
    async (request, reply) => {
      const { from, to } = request.query;
      const { entries } = await readLedger(pool, request.query, timeZone);
      const file = writeCsv([
        ["date", "kind", "category", "method", "amount", "patient", "specialist", "note", "by"],
        ...entries
          .filter((entry) => !entry.voided)
          .map((e) => [
            new Date(e.happenedAt).toISOString().slice(0, 10),
            e.kind,
            e.category,
            e.method,
            (e.amountCents / 100).toFixed(2),
            e.patientName,
            e.specialistName,
            e.note,
            e.userName,
          ]),
      ]);
      return reply
        .type("text/csv; charset=utf-8")
        .header("content-disposition", `attachment; filename="ledger-${from}-${to}.csv"`)
        .send(file);
    },
  );

  app.post(
    "/api/admin/ledger",
    {
      onRequest,
      schema: {
        tags,
        summary: "Write down an expense, or an income that is not from a visit",
        body: Type.Object({
          kind: Type.Union([Type.Literal("income"), Type.Literal("expense")]),
          category: ManualCategory,
          method: DeskMethod,
          amountCents: Money,
          note: Type.String({ maxLength: 300 }),
        }),
        response: { 201: saved },
      },
    },
    async (request, reply) => {
      const id = await writeEntry(pool, { ...request.body, user: signedIn(request) }, now());
      return reply.code(201).send({ id });
    },
  );

  app.post(
    "/api/admin/ledger/:id/void",
    {
      onRequest,
      schema: {
        tags,
        summary: "Cross out an entry that was a mistake",
        params: IdParams,
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await voidEntry(pool, request.params.id, signedIn(request), now());
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/api/admin/payroll",
    {
      onRequest,
      schema: {
        tags,
        summary: "What each specialist earned and was not paid yet",
        querystring: Type.Object({ until: LocalDate }),
        response: { 200: Type.Array(PayrollRow) },
      },
    },
    (request) => readPayroll(pool, request.query.until, timeZone),
  );

  app.put(
    "/api/admin/payroll/:id",
    {
      onRequest,
      schema: {
        tags,
        summary: "How much a specialist earns for a visit",
        params: IdParams,
        body: Type.Object({
          percent: Type.Integer({ minimum: 0, maximum: 100 }),
          fixedCents: Type.Integer({ minimum: 0, maximum: 100_000_000 }),
        }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await setRate(pool, request.params.id, request.body);
      return reply.code(204).send(null);
    },
  );

  app.post(
    "/api/admin/payroll/:id/pay",
    {
      onRequest,
      schema: {
        tags,
        summary: "Note that a specialist was paid",
        params: IdParams,
        body: Type.Object({ until: LocalDate, method: DeskMethod }),
        response: { 200: Type.Object({ amountCents: Type.Integer() }) },
      },
    },
    (request) =>
      paySalary(
        pool,
        { specialistId: request.params.id, ...request.body },
        signedIn(request),
        timeZone,
        now(),
      ),
  );
}
