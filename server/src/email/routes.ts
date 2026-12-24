import { type Static, Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow } from "../auth/guards.ts";
import { AppError } from "../errors.ts";
import { Id, IdParams, Instant } from "../schemas.ts";

// The text is left out on purpose: it can contain a private link.
const EmailView = Type.Object({
  id: Id,
  kind: Type.String(),
  to: Type.String(),
  subject: Type.String(),
  status: Type.Union([Type.Literal("pending"), Type.Literal("sent"), Type.Literal("failed")]),
  attempts: Type.Integer(),
  lastError: Type.Union([Type.String(), Type.Null()]),
  createdAt: Instant,
});

export function emailRoutes(app: App, { pool, now, mailer }: Context) {
  const onRequest = allow("admin");
  const tags = ["Administration"];

  app.get(
    "/api/admin/emails",
    {
      onRequest,
      schema: {
        tags,
        summary: "The last 100 emails and whether they were sent",
        response: {
          200: Type.Object({
            canSend: Type.Boolean({ description: "False when no mail server is configured" }),
            emails: Type.Array(EmailView),
          }),
        },
      },
    },
    async () => {
      const result = await pool.query<Static<typeof EmailView>>(
        `SELECT id, kind, to_address AS "to", subject, status, attempts,
                last_error AS "lastError", created_at AS "createdAt"
         FROM emails ORDER BY id DESC LIMIT 100`,
      );
      return { canSend: mailer !== null, emails: result.rows };
    },
  );

  app.post(
    "/api/admin/emails/:id/retry",
    {
      onRequest,
      schema: {
        tags,
        summary: "Try a failed email again",
        params: IdParams,
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      const updated = await pool.query(
        `UPDATE emails SET status = 'pending', attempts = 0, next_attempt_at = $2
         WHERE id = $1 AND status = 'failed'`,
        [request.params.id, now()],
      );
      if (updated.rowCount === 0) {
        throw new AppError(409, "not_failed", "Emailul nu este în starea „eșuat”.");
      }
      return reply.code(204).send(null);
    },
  );
}
