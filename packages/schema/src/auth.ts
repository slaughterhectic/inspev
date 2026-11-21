import { z } from "zod";
import { Id, Timestamp } from "./common";

/**
 * Device pairing & authentication for the mobile app (and the web app's own
 * "inspector mode" — see session.ts for the web login). The inspector isn't
 * expected to be tech-savvy, so mobile access is granted by scanning a QR
 * generated in the web app — there's no password on the device.
 *
 * Two secrets, never the same: a short-lived single-use *enrollment code* (what
 * the QR carries) is exchanged for a long-lived *device token* (the Bearer the
 * app sends on every request). The token lives only on the device and as a hash
 * in the DB — it never appears on a screen. See apps/api/src/modules/auth.
 */

/** Minimal inspector identity the device caches after pairing. */
export const InspectorIdentity = z.object({
  id: Id,
  name: z.string(),
  /** The admin registered a signature for this inspector (the app may use it instead of drawing). */
  hasSignature: z.boolean().optional().default(false),
});
export type InspectorIdentity = z.infer<typeof InspectorIdentity>;

/**
 * Payload encoded in the pairing QR. `url` is the API base the device should
 * call (lets the same build target dev LAN IP or the prod domain).
 */
export const EnrollmentQr = z.object({
  v: z.literal(1),
  url: z.string().url(),
  code: z.string().min(1),
});
export type EnrollmentQr = z.infer<typeof EnrollmentQr>;

/** What the admin endpoint returns when a QR is generated (web renders the QR). */
export const EnrollmentTicket = z.object({
  code: z.string(),
  /** API base to embed in the QR; empty when the server has no PUBLIC_API_URL set. */
  url: z.string(),
  expiresAt: Timestamp,
});
export type EnrollmentTicket = z.infer<typeof EnrollmentTicket>;

/** Body the device posts to redeem a pairing code. */
export const EnrollmentRequest = z.object({ code: z.string().min(1) });
export type EnrollmentRequest = z.infer<typeof EnrollmentRequest>;

/** Returned on successful pairing: the long-lived device token + who it belongs to. */
export const DeviceSession = z.object({
  token: z.string(),
  expiresAt: Timestamp,
  inspector: InspectorIdentity,
});
export type DeviceSession = z.infer<typeof DeviceSession>;

/** What /auth/me returns to a paired device (no token — it already holds it). */
export const DeviceSessionInfo = z.object({
  inspector: InspectorIdentity,
  expiresAt: Timestamp,
});
export type DeviceSessionInfo = z.infer<typeof DeviceSessionInfo>;

/** Header the device sends its token in. */
export const AUTH_HEADER = "Authorization";

/**
 * A work-order QR is a *separate* secret from device enrollment: it just names
 * the OS, so any already-paired device (or logged-in web inspector) can scan it
 * to jump straight into that OS. Carries no auth — claiming the OS still goes
 * through the normal assignment/permission check server-side.
 */
export const WorkOrderQr = z.object({
  v: z.literal(1),
  ordemServicoId: Id,
});
export type WorkOrderQr = z.infer<typeof WorkOrderQr>;
