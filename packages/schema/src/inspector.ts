import { z } from "zod";
import { Id, Timestamp } from "./common";
import { isValidCpf } from "./document";

/**
 * An inspector: the field person who carries out an inspection via a paired
 * device (or the web's inspector mode). The CPF is required and unique — it's
 * the deduplication key, so the same person can't be registered twice. Stored
 * as 11 digits (no punctuation). Distinct from `users` (back-office web
 * logins): an inspector is a field-signing identity, a user is a web account.
 *
 * There is no separate "active" flag: an inspector is active when a device is
 * paired and inactive once access is revoked. That whole state is derived from
 * device pairings (see ./auth) and surfaced via `InspectorWithAccess`.
 */
export const Inspector = z.object({
  id: Id,
  name: z.string().min(1).max(200),
  cpf: z.string(),
  email: z.string().email().nullable(),
  /** True for a Responsável Técnico who can co-sign/approve certain forms. */
  isResponsavelTecnico: z.boolean(),
  /** A signature is on file (uploaded/drawn once by the admin) — fetched separately. */
  hasSignature: z.boolean().optional().default(false),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Inspector = z.infer<typeof Inspector>;

/**
 * App-access state derived from device pairings — the inspector's only notion of
 * "active" for the paired-device path. Shown in the web directory:
 * - none:    no device paired and no QR waiting (never set up)
 * - pending: a pairing QR was generated and not yet scanned (still valid)
 * - active:  a device is paired with a live token
 * - revoked: access was revoked (or the last token expired) and none is active
 */
export const InspectorAccessStatus = z.enum(["none", "pending", "active", "revoked"]);
export type InspectorAccessStatus = z.infer<typeof InspectorAccessStatus>;

export const InspectorWithAccess = Inspector.extend({
  accessStatus: InspectorAccessStatus,
  /** Expiry of the active device token, if any (sliding idle window). */
  deviceExpiresAt: Timestamp.nullable(),
  /** When the active device last contacted the API. */
  deviceLastSeenAt: Timestamp.nullable(),
  /**
   * When the active device token was issued. Stable per pairing, so the admin UI
   * can tell an existing pairing apart from a fresh one — a re-pair changes it,
   * which is how "generate a new QR" confirms the re-scan without revoking the
   * old device up front.
   */
  devicePairedAt: Timestamp.nullable(),
});
export type InspectorWithAccess = z.infer<typeof InspectorWithAccess>;

// ---- Input shape (what the web client sends when managing the directory) ----

const CpfInput = z
  .string()
  .transform((s) => s.replace(/\D/g, ""))
  .refine((s) => s.length > 0, "Informe o CPF")
  .refine(isValidCpf, "CPF inválido");

const EmailInput = z.string().trim().toLowerCase().pipe(z.string().email("E-mail inválido"));

export const NewInspector = z.object({
  name: z.string().trim().min(1, "Informe o nome do inspetor").max(200, "Nome muito longo"),
  cpf: CpfInput,
  email: EmailInput.nullable().optional(),
  isResponsavelTecnico: z.boolean().optional().default(false),
});
export type NewInspector = z.infer<typeof NewInspector>;

/** Editing an inspector has the same shape as creating one. */
export const UpdateInspector = NewInspector;
export type UpdateInspector = z.infer<typeof UpdateInspector>;
