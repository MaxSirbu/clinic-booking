import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, atReception, signedIn } from "../auth/guards.ts";
import { IdParams, WaitingView } from "../schemas.ts";
import { readFeed, writeCalendar } from "./calendar.ts";
import { leaveWaitingList, listWaiting } from "./waiting-list.ts";

export function calendarRoutes(app: App, { config, pool, now }: Context) {
  const feedUrl = (key: string) => ({ url: `${config.appUrl}/api/calendars/${key}/agenda.ics` });
  const Feed = Type.Object({ url: Type.String() });
  const tags = ["Appointments"];

  app.get(
    "/api/calendars/:key/agenda.ics",
    {
      schema: {
        tags,
        summary: "The agenda of a specialist, for a calendar app",
        description: "Has the services, but no names of patients: other companies read this.",
        params: Type.Object({ key: Type.String({ format: "uuid" }) }),
        response: { 200: Type.String() },
      },
    },
    async (request, reply) => {
      const { specialist, events } = await readFeed(pool, request.params.key, now());
      const file = writeCalendar(
        config.clinicName,
        events.map(({ id, service, ...times }) => ({
          ...times,
          uid: `appointment-${id}@clinic-booking`,
          title: service,
          address: specialist.address,
          url: `${config.appUrl}/appointments/${id}`,
        })),
        now(),
      );
      return reply.type("text/calendar; charset=utf-8").send(file);
    },
  );

  app.get(
    "/api/my-calendar",
    {
      onRequest: allow("specialist"),
      schema: { tags, summary: "The secret address of my calendar", response: { 200: Feed } },
    },
    async (request) => {
      const result = await pool.query<{ key: string }>(
        "SELECT calendar_key AS key FROM specialists WHERE user_id = $1",
        [signedIn(request).id],
      );
      return feedUrl(result.rows[0]!.key);
    },
  );

  app.post(
    "/api/my-calendar/reset",
    {
      onRequest: allow("specialist"),
      schema: {
        tags,
        summary: "Get a new address, so the old one stops working",
        response: { 200: Feed },
      },
    },
    async (request) => {
      const result = await pool.query<{ key: string }>(
        `UPDATE specialists SET calendar_key = gen_random_uuid() WHERE user_id = $1
         RETURNING calendar_key AS key`,
        [signedIn(request).id],
      );
      return feedUrl(result.rows[0]!.key);
    },
  );

  app.get(
    "/api/admin/waiting-list",
    {
      onRequest: atReception,
      schema: {
        tags: ["Reception"],
        summary: "Who waits for a free time",
        response: { 200: Type.Array(WaitingView) },
      },
    },
    () => listWaiting(pool, now()),
  );

  app.delete(
    "/api/admin/waiting-list/:id",
    {
      onRequest: atReception,
      schema: {
        tags: ["Reception"],
        summary: "Take someone off the waiting list",
        params: IdParams,
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await leaveWaitingList(pool, request.params.id);
      return reply.code(204).send(null);
    },
  );
}
