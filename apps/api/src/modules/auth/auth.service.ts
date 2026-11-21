import { deletePushTokensFor } from "../../platform/push";
import { config } from "../../platform/config";
import { generateSecret, hashSecret } from "../../platform/tokens";
import { NotFoundError, ValidationError } from "../../platform/http";
import * as inspectorRepo from "../inspectors/inspector.repo";
import * as repo from "./auth.repo";
import type { DeviceSession, DeviceSessionInfo, EnrollmentTicket } from "@inspev/schema";

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Result of validating a Bearer token (consumed by the device-auth middleware). */
export type AuthResult =
  | { ok: true; inspectorId: string }
  | { ok: false; reason: "invalid" | "expired" | "revoked" };

function deviceExpiry(): Date {
  return new Date(Date.now() + config.auth.deviceIdleDays * DAY);
}

/** Admin: generate a pairing QR for an inspector. */
export async function createEnrollment(inspectorId: string): Promise<EnrollmentTicket> {
  const inspector = await inspectorRepo.findInspector(inspectorId);
  if (!inspector) throw new NotFoundError("Inspector");

  const code = generateSecret(16);
  const expiresAt = new Date(Date.now() + config.auth.enrollmentTtlMinutes * MINUTE);
  await repo.createEnrollment(inspectorId, hashSecret(code), expiresAt);
  return { code, url: config.publicApiUrl, expiresAt };
}

/** Device: redeem a pairing code for a long-lived token. */
export async function enroll(code: string): Promise<DeviceSession> {
  const enrollment = await repo.findEnrollmentByHash(hashSecret(code));
  if (!enrollment || enrollment.usedAt || enrollment.expiresAt <= new Date()) {
    throw new ValidationError("Código de pareamento inválido ou expirado.");
  }
  const inspector = await inspectorRepo.findInspector(enrollment.inspectorId);
  if (!inspector) {
    throw new ValidationError("Inspetor indisponível.");
  }

  const token = generateSecret(32);
  const expiresAt = deviceExpiry();
  const redeemed = await repo.redeemEnrollment(enrollment.id, inspector.id, hashSecret(token), expiresAt);
  if (!redeemed) throw new ValidationError("Código de pareamento já utilizado.");

  return { token, expiresAt, inspector: { id: inspector.id, name: inspector.name, hasSignature: inspector.hasSignature } };
}

/** Middleware path: validate a Bearer token and slide its idle window. */
export async function authenticate(token: string): Promise<AuthResult> {
  const row = await repo.findTokenByHash(hashSecret(token));
  if (!row) return { ok: false, reason: "invalid" };
  if (row.revokedAt) return { ok: false, reason: "revoked" };
  if (row.expiresAt <= new Date()) return { ok: false, reason: "expired" };

  // Slide expiry forward, but write at most once per day to avoid a write per request.
  const stale = !row.lastSeenAt || Date.now() - row.lastSeenAt.getTime() > DAY;
  if (stale) await repo.touchToken(row.tokenId, deviceExpiry());

  return { ok: true, inspectorId: row.inspectorId };
}

/** Device: who am I + current token expiry (called after authenticate). */
export async function me(inspectorId: string): Promise<DeviceSessionInfo> {
  const inspector = await inspectorRepo.findInspector(inspectorId);
  if (!inspector) throw new NotFoundError("Inspector");
  const expiresAt = await repo.findActiveTokenExpiry(inspectorId);
  if (!expiresAt) throw new ValidationError("Sessão indisponível.");
  return { inspector: { id: inspector.id, name: inspector.name, hasSignature: inspector.hasSignature }, expiresAt };
}

/** Admin: revoke a device's access immediately (and cancel any pending QR). */
export async function revoke(inspectorId: string): Promise<void> {
  const inspector = await inspectorRepo.findInspector(inspectorId);
  if (!inspector) throw new NotFoundError("Inspector");
  await repo.revokeAccess(inspectorId);
  await deletePushTokensFor(inspectorId);
}
