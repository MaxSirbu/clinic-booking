import type { FastifyRequest } from "fastify";
import type { App, Context } from "../app.ts";
import { AppError } from "../errors.ts";
import { findSessionUser, type Role, type User } from "./sessions.ts";

declare module "fastify" {
  interface FastifyRequest {
    user: User | null;
  }
}

export const SESSION_COOKIE = "session";

/** Finds out who is asking, before any route runs. */
export function identifyUsers(app: App, { pool, now }: Context) {
  app.decorateRequest("user", null);
  app.addHook("onRequest", async (request) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) request.user = await findSessionUser(pool, token, now());
  });
}

/** Route option that lets in only signed-in users, optionally only some roles. */
export function allow(...roles: Role[]) {
  return async (request: FastifyRequest) => {
    const user = signedIn(request);
    if (roles.length > 0 && !roles.includes(user.role)) {
      throw new AppError(403, "forbidden", {
        en: "You do not have access to this page.",
        ro: "Nu aveți acces la această pagină.",
      });
    }
  };
}

/** For the pages the reception works in. The administrator can use them too. */
export const atReception = allow("reception", "admin");

export function signedIn(request: FastifyRequest): User {
  if (!request.user)
    throw new AppError(401, "not_signed_in", {
      en: "Sign in to continue.",
      ro: "Intrați în cont pentru a continua.",
    });
  return request.user;
}
