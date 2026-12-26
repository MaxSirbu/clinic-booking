import type { FastifyReply } from "fastify";
import { Type } from "typebox";
import type { App, Context } from "../app.ts";
import { inTransaction } from "../db/pool.ts";
import { AppError } from "../errors.ts";
import { sensitive } from "../protection.ts";
import { Email, Language, UserView } from "../schemas.ts";
import { allow, SESSION_COOKIE, signedIn } from "./guards.ts";
import { choosePasswordWithLink, sendPasswordLink } from "./password-links.ts";
import { passwordMatches } from "./passwords.ts";
import { createSession, deleteSession, SESSION_DAYS, type User } from "./sessions.ts";

const Password = Type.String({ minLength: 10, maxLength: 200 });

export function authRoutes(app: App, { config, pool, now }: Context) {
  const cookie = {
    path: "/",
    httpOnly: true, // JavaScript in the page cannot read it.
    sameSite: "lax", // Other sites cannot send it with their forms.
    secure: config.production,
  } as const;

  const remember = (reply: FastifyReply, token: string) =>
    reply.setCookie(SESSION_COOKIE, token, { ...cookie, maxAge: SESSION_DAYS * 24 * 60 * 60 });

  // Emails are written long after the visit, so the language is kept with the account.
  const saveLanguage = (userId: number, language: Language) =>
    pool.query("UPDATE users SET language = $2 WHERE id = $1", [userId, language]);

  app.post(
    "/api/auth/login",
    {
      config: sensitive,
      schema: {
        tags: ["Account"],
        summary: "Sign in",
        body: Type.Object({ email: Email, password: Type.String({ maxLength: 200 }) }),
        response: { 200: UserView },
      },
    },
    async (request, reply) => {
      const found = await pool.query<User & { passwordHash: string | null }>(
        `SELECT id, email, full_name AS "fullName", role, password_hash AS "passwordHash"
         FROM users WHERE lower(email) = lower($1) AND disabled_at IS NULL`,
        [request.body.email.trim()],
      );
      const user = found.rows[0];
      const matches = await passwordMatches(user?.passwordHash, request.body.password);
      if (!user || !matches) {
        throw new AppError(401, "wrong_credentials", {
          en: "The email or the password is not correct.",
          ro: "Emailul sau parola nu sunt corecte.",
        });
      }
      await saveLanguage(user.id, request.language);
      remember(reply, await createSession(pool, user.id, now()));
      return user;
    },
  );

  app.post(
    "/api/auth/logout",
    { schema: { tags: ["Account"], summary: "Sign out", response: { 204: Type.Null() } } },
    async (request, reply) => {
      const token = request.cookies[SESSION_COOKIE];
      if (token) await deleteSession(pool, token);
      reply.clearCookie(SESSION_COOKIE, cookie);
      return reply.code(204).send(null);
    },
  );

  app.post(
    "/api/auth/forgot-password",
    {
      config: sensitive,
      schema: {
        tags: ["Account"],
        summary: "Email a link for choosing a new password",
        description: "Answers the same whether or not the account exists.",
        body: Type.Object({ email: Email }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      const found = await pool.query<User & { language: Language | null }>(
        `SELECT id, email, full_name AS "fullName", role, language FROM users
         WHERE lower(email) = lower($1) AND disabled_at IS NULL`,
        [request.body.email.trim()],
      );
      const user = found.rows[0];
      if (user) {
        await inTransaction(pool, (db) => sendPasswordLink(db, user, "forgotten", config, now()));
      }
      return reply.code(204).send(null);
    },
  );

  app.post(
    "/api/auth/choose-password",
    {
      config: sensitive,
      schema: {
        tags: ["Account"],
        summary: "Choose a password with the link from the email",
        body: Type.Object({ token: Type.String({ maxLength: 100 }), password: Password }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await choosePasswordWithLink(pool, request.body.token, request.body.password, now());
      return reply.code(204).send(null);
    },
  );

  app.get(
    "/api/auth/me",
    {
      schema: {
        tags: ["Account"],
        summary: "Who is signed in, or null for a visitor",
        response: { 200: Type.Union([UserView, Type.Null()]) },
      },
    },
    async (request, reply) => reply.send(request.user),
  );

  app.put(
    "/api/auth/language",
    {
      onRequest: allow(),
      schema: {
        tags: ["Account"],
        summary: "Choose the language of the emails",
        body: Type.Object({ language: Language }),
        response: { 204: Type.Null() },
      },
    },
    async (request, reply) => {
      await saveLanguage(signedIn(request).id, request.body.language);
      return reply.code(204).send(null);
    },
  );
}
