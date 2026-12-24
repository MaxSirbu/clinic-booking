import { hash, verify } from "@node-rs/argon2";

// Argon2id with the settings OWASP recommends: slow enough to make guessing expensive.
const OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, OPTIONS);

const unusedHash = hashPassword("nobody has this password");

/**
 * Does the same slow work even when the account does not exist. Otherwise a fast answer
 * would tell a stranger which emails belong to the clinic's patients.
 */
export async function passwordMatches(stored: string | null | undefined, password: string) {
  const matches = await verify(stored ?? (await unusedHash), password);
  return matches && Boolean(stored);
}
