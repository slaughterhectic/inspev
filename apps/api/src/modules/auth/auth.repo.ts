import { db } from "../../platform/db";
import type { SQL } from "bun";

/**
 * Data access for device pairing. Stores only secret hashes; callers pass the
 * already-hashed code/token. Enrollment redemption and token issuance happen in
 * one transaction so single-use and one-device-per-inspector hold under races.
 */

export interface EnrollmentRow {
  id: string;
  inspectorId: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export interface TokenRow {
  tokenId: string;
  inspectorId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  lastSeenAt: Date | null;
}

/** Creates a pairing code, invalidating any previous unused code for the inspector. */
export async function createEnrollment(
  inspectorId: string,
  codeHash: string,
  expiresAt: Date,
): Promise<void> {
  const sql = db();
  await sql.begin(async (tx: SQL) => {
    await tx`
      update enrollment_codes set used_at = now()
      where inspector_id = ${inspectorId} and used_at is null`;
    await tx`
      insert into enrollment_codes (inspector_id, code_hash, expires_at)
      values (${inspectorId}, ${codeHash}, ${expiresAt})`;
  });
}

export async function findEnrollmentByHash(codeHash: string): Promise<EnrollmentRow | null> {
  const sql = db();
  const [row] = await sql`
    select id, inspector_id as "inspectorId", expires_at as "expiresAt", used_at as "usedAt"
    from enrollment_codes where code_hash = ${codeHash}`;
  return row ?? null;
}

/**
 * Atomically: mark the code used (single-use guard), revoke the inspector's
 * existing tokens (one device at a time), and issue the new token. Returns false
 * if the code was already consumed by a concurrent request.
 */
export async function redeemEnrollment(
  enrollmentId: string,
  inspectorId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<boolean> {
  const sql = db();
  return await sql.begin(async (tx: SQL) => {
    const consumed = await tx`
      update enrollment_codes set used_at = now()
      where id = ${enrollmentId} and used_at is null
      returning id`;
    if (consumed.length === 0) return false;

    await tx`
      update device_tokens set revoked_at = now()
      where inspector_id = ${inspectorId} and revoked_at is null`;
    await tx`
      insert into device_tokens (inspector_id, token_hash, expires_at)
      values (${inspectorId}, ${tokenHash}, ${expiresAt})`;
    return true;
  });
}

export async function findTokenByHash(tokenHash: string): Promise<TokenRow | null> {
  const sql = db();
  const [row] = await sql`
    select id as "tokenId", inspector_id as "inspectorId",
           expires_at as "expiresAt", revoked_at as "revokedAt",
           last_seen_at as "lastSeenAt"
    from device_tokens
    where token_hash = ${tokenHash}`;
  return row ?? null;
}

/** Slides the idle window forward and records contact (called at most once/day). */
export async function touchToken(tokenId: string, expiresAt: Date): Promise<void> {
  const sql = db();
  await sql`
    update device_tokens set last_seen_at = now(), expires_at = ${expiresAt}
    where id = ${tokenId}`;
}

/** Expiry of the inspector's active (non-revoked, non-expired) token, if any. */
export async function findActiveTokenExpiry(inspectorId: string): Promise<Date | null> {
  const sql = db();
  const [row] = await sql`
    select expires_at as "expiresAt" from device_tokens
    where inspector_id = ${inspectorId} and revoked_at is null and expires_at > now()
    order by created_at desc limit 1`;
  return row?.expiresAt ?? null;
}

/** Revokes every active token and pending code for an inspector. */
export async function revokeAccess(inspectorId: string): Promise<void> {
  const sql = db();
  await sql.begin(async (tx: SQL) => {
    await tx`
      update device_tokens set revoked_at = now()
      where inspector_id = ${inspectorId} and revoked_at is null`;
    await tx`
      update enrollment_codes set used_at = now()
      where inspector_id = ${inspectorId} and used_at is null`;
  });
}
