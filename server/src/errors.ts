import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import pg from "pg";
import type { Text } from "./language.ts";

/** An error the client is allowed to see. Everything else becomes a plain 500. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly text: Text;

  constructor(status: number, code: string, text: Text) {
    super(text.en);
    this.status = status;
    this.code = code;
    this.text = text;
  }
}

export const notFound = (text: Text) => new AppError(404, "not_found", text);

const brokeRule = (error: unknown, code: string, constraint: string) =>
  error instanceof pg.DatabaseError && error.code === code && error.constraint === constraint;

/** True when the database refused a value that already exists. */
export const isUniqueViolation = (error: unknown, constraint: string) =>
  brokeRule(error, "23505", constraint);

/** True when the database refused a period that overlaps another one. */
export const isOverlap = (error: unknown, constraint: string) =>
  brokeRule(error, "23P01", constraint);

export function handleError(
  error: FastifyError | AppError,
  request: FastifyRequest,
  reply: FastifyReply,
) {
  const answer = (status: number, code: string, text: Text) =>
    reply.code(status).send({ code, message: text[request.language] });

  if (error instanceof AppError) return answer(error.status, error.code, error.text);
  if ("validation" in error && error.validation) {
    return answer(400, "invalid_request", {
      en: `Invalid data: ${error.message}`,
      ro: `Date invalide: ${error.message}`,
    });
  }
  const status = "statusCode" in error ? (error.statusCode ?? 500) : 500;
  if (status < 500) {
    return reply.code(status).send({ code: "request_error", message: error.message });
  }
  request.log.error(error);
  return answer(500, "internal", {
    en: "Something went wrong. Try again.",
    ro: "A apărut o eroare. Încercați din nou.",
  });
}
