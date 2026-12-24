import { createHash, randomBytes } from "node:crypto";

/** A random secret for the user, and the hash of it that we keep. */
export function createToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}

export const hashToken = (token: string) => createHash("sha256").update(token).digest();
