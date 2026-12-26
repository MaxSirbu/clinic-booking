import type { Config } from "../config.ts";
import { type Db, inTransaction, type Pool } from "../db/pool.ts";
import { queueEmail } from "../email/outbox.ts";
import { choosePassword } from "../email/templates.ts";
import { AppError } from "../errors.ts";
import type { Language } from "../schemas.ts";
import { hashPassword } from "./passwords.ts";
import { createToken, hashToken } from "./tokens.ts";

const HOUR = 60 * 60_000;

type Reason = "forgotten" | "invited";

/** A link for choosing a password. It works once, and only for a limited time. */
export async function createPasswordLink(
  db: Db,
  userId: number,
  reason: Reason,
  config: Config,
  now: Date,
) {
  const { token, hash } = createToken();
  const hours = reason === "invited" ? 7 * 24 : 1;
  await db.query(
    "INSERT INTO password_links (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
    [hash, userId, new Date(now.getTime() + hours * HOUR)],
  );
  // After "#", so the browser never sends the token in the address of a request.
  return `${config.appUrl}/new-password#${token}`;
}

export async function sendPasswordLink(
  db: Db,
  user: { id: number; email: string; fullName: string; language: Language | null },
  reason: Reason,
  config: Config,
  now: Date,
) {
  const link = await createPasswordLink(db, user.id, reason, config, now);
  await queueEmail(
    db,
    { kind: "choose_password", to: user.email, ...choosePassword(config, user, link, reason) },
    now,
  );
}

export async function choosePasswordWithLink(
  pool: Pool,
  token: string,
  password: string,
  now: Date,
) {
  const passwordHash = await hashPassword(password);
  await inTransaction(pool, async (db) => {
    const used = await db.query<{ userId: number }>(
      `DELETE FROM password_links WHERE token_hash = $1 AND expires_at > $2
       RETURNING user_id AS "userId"`,
      [hashToken(token), now],
    );
    const userId = used.rows[0]?.userId;
    if (userId === undefined) {
      throw new AppError(400, "bad_link", {
        en: "This link is no longer valid. Ask for another one.",
        ro: "Linkul nu mai este valabil. Cereți altul.",
      });
    }
    await db.query("UPDATE users SET password_hash = $2 WHERE id = $1", [userId, passwordHash]);
    // Whoever knew the old password, or holds another link, loses access now.
    await db.query("DELETE FROM password_links WHERE user_id = $1", [userId]);
    await db.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
  });
}
