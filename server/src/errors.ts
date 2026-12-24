import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import pg from "pg";

/** An error the client is allowed to see. Everything else becomes a plain 500. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const notFound = (message: string) => new AppError(404, "not_found", message);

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
  if (error instanceof AppError) {
    return reply.code(error.status).send({ code: error.code, message: error.message });
  }
  if ("validation" in error && error.validation) {
    return reply
      .code(400)
      .send({ code: "invalid_request", message: `Date invalide: ${error.message}` });
  }
  const status = "statusCode" in error ? (error.statusCode ?? 500) : 500;
  if (status < 500) {
    return reply.code(status).send({ code: "request_error", message: error.message });
  }
  request.log.error(error);
  return reply
    .code(500)
    .send({ code: "internal", message: "A apărut o eroare. Încercați din nou." });
}
