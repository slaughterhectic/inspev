import { randomBytes, createHash } from "node:crypto";
import { password } from "bun";

/**
 * Opaque secrets for device pairing & web sessions. Enrollment codes, device
 * tokens and session tokens are all high-entropy random strings, so a fast
 * hash (sha256) is the right primitive to store and look them up by — bcrypt/
 * argon2 are for low-entropy passwords (see `hashPassword`/`verifyPassword`).
 */
export function generateSecret(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

/** Argon2id password hashing for user accounts (Bun.password, no extra dep). */
export async function hashPassword(plain: string): Promise<string> {
  return password.hash(plain, { algorithm: "argon2id" });
}

export async function verifyPassword(plain: string, storedHash: string): Promise<boolean> {
  return password.verify(plain, storedHash);
}
