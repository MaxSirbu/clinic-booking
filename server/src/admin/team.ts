import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { allow, signedIn } from "../auth/guards.ts";
import { sendPasswordLink } from "../auth/password-links.ts";
import { type Db, inTransaction } from "../db/pool.ts";
import { AppError, isUniqueViolation, notFound } from "../errors.ts";
import { Email, Id, IdParams, type Language, TeamMember } from "../schemas.ts";

const noColleague = () => notFound({ en: "This account does not exist.", ro: "Contul nu există." });

/** Everyone who can sign in. Specialists are added on their own page, with their services. */
export function teamRoutes(app: App, { config, pool, now }: Context) {
  const onRequest = allow("admin");
  const tags = ["Administration"];

  app.get(
    "/api/admin/team",
    {
      onRequest,
      schema: {
        tags,
        summary: "Everyone who has an account",
        response: { 200: Type.Array(TeamMember) },
      },
    },
    async () => {
      const result = await pool.query<TeamMember>(
        `SELECT id, full_name AS "fullName", email, role, disabled_at IS NOT NULL AS disabled,
                password_hash IS NULL AS invited
         FROM users ORDER BY disabled_at NULLS FIRST, full_name`,
      );
      return result.rows;
    },
  );

  app.post(
    "/api/admin/team",
    {
      onRequest,
      schema: {
        tags,
        summary: "Add a colleague and invite them by email to choose a password",
        body: Type.Object({
          fullName: Type.String({ minLength: 2, maxLength: 100, pattern: "\\S" }),
          email: Email,
          role: Type.Enum(["reception", "admin"]),
        }),
        response: { 201: Type.Object({ id: Id }) },
      },
    },
    async (request, reply) => {
      const { fullName, email, role } = request.body;
      const id = await inTransaction(pool, async (db) => {
        const added = await db.query<{ id: number }>(
          "INSERT INTO users (email, full_name, role) VALUES ($1, $2, $3) RETURNING id",
          [email.trim(), fullName.trim(), role],
        );
        await invite(db, added.rows[0]!.id);
        return added.rows[0]!.id;
      }).catch((error) => {
        if (isUniqueViolation(error, "users_email_unique")) {
          throw new AppError(409, "email_taken", {
            en: "There is already an account with this email.",
            ro: "Există deja un cont cu acest email.",
          });
        }
        throw error;
      });
      return reply.code(201).send({ id });
    },
  );

  app.post(
    "/api/admin/team/:id/invite",
    {
      onRequest,
      schema: {
        tags,
        summary: "Send the invitation again",
        params: IdParams,
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await inTransaction(pool, (db) => invite(db, request.params.id));
      return reply.code(204).send(null);
    },
  );

  app.put(
    "/api/admin/team/:id/access",
    {
      onRequest,
      schema: {
        tags,
        summary: "Close or open somebody's account",
        description: "A closed account is signed out everywhere at once.",
        params: IdParams,
        body: Type.Object({ allowed: Type.Boolean() }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const { allowed } = request.body;
      if (id === signedIn(request).id) {
        throw new AppError(409, "yourself", {
          en: "You cannot close your own account.",
          ro: "Nu vă puteți închide propriul cont.",
        });
      }
      await inTransaction(pool, async (db) => {
        const changed = await db.query("UPDATE users SET disabled_at = $2 WHERE id = $1", [
          id,
          allowed ? null : now(),
        ]);
        if (changed.rowCount === 0) throw noColleague();
        if (allowed) return;
        await db.query("DELETE FROM sessions WHERE user_id = $1", [id]);
        await db.query("DELETE FROM password_links WHERE user_id = $1", [id]);
      });
      return reply.code(204).send(null);
    },
  );

  async function invite(db: Db, id: number) {
    const found = await db.query<{
      id: number;
      email: string;
      fullName: string;
      language: Language | null;
    }>(
      `SELECT id, email, full_name AS "fullName", language FROM users
       WHERE id = $1 AND password_hash IS NULL AND disabled_at IS NULL`,
      [id],
    );
    if (!found.rows[0]) throw noColleague();
    await sendPasswordLink(db, found.rows[0], "invited", config, now());
  }
}
