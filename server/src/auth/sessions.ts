import type { Db } from "../db/pool.ts";
import { createToken, hashToken } from "./tokens.ts";

export type Role = "specialist" | "reception" | "admin";
export type User = { id: number; email: string; fullName: string; role: Role };

export const SESSION_DAYS = 14;

export async function createSession(db: Db, userId: number, now: Date): Promise<string> {
  const { token, hash } = createToken();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60_000);
  await db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
    hash,
    userId,
    expiresAt,
  ]);
  return token;
}

export async function findSessionUser(db: Db, token: string, now: Date): Promise<User | null> {
  const result = await db.query<User>(
    `SELECT u.id, u.email, u.full_name AS "fullName", u.role
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > $2 AND u.disabled_at IS NULL`,
    [hashToken(token), now],
  );
  return result.rows[0] ?? null;
}

export async function deleteSession(db: Db, token: string) {
  await db.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
}
