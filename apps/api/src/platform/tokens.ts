import { randomBytes, createHash } from "node:crypto";

/**
 * Opaque secrets for device pairing. Enrollment codes and device tokens are both
 * high-entropy random strings, so a fast hash (sha256) is the right primitive to
 * store them — bcrypt/argon2 are for low-entropy passwords, not needed here. We
 * persist only the hash and look rows up by it.
 */
export function generateSecret(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}
