import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { atReception } from "../auth/guards.ts";
import { AppError } from "../errors.ts";
import { EmailView, IdParams } from "../schemas.ts";

export function emailRoutes(app: App, { pool, now, mailer }: Context) {
  const onRequest = atReception;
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
      const result = await pool.query<EmailView>(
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
        throw new AppError(409, "not_failed", {
          en: "This email has not failed.",
          ro: "Emailul nu este în starea „eșuat”.",
        });
      }
      return reply.code(204).send(null);
    },
  );
}
