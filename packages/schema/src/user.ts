import { z } from "zod";
import { Id, Timestamp } from "./common";
import { Permission } from "./permission";

/**
 * A back-office web account — distinct from `Inspector` (a field-signing
 * identity reached via device QR pairing). `hallas`'s admin surface had no real
 * login at all; this is that "very proper user management": email+password,
 * a configurable role, and an active flag an admin can flip instead of deleting
 * the account.
 */
export const User = z.object({
  id: Id,
  name: z.string().min(1).max(200),
  email: z.string().email(),
  roleId: Id,
  roleName: z.string(),
  /** Linked field-signing identity, for an Inspector/Responsável Técnico who
   * works through the web app instead of (or in addition to) a paired device. */
  inspectorId: Id.nullable(),
  isActive: z.boolean(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
  lastLoginAt: Timestamp.nullable(),
});
export type User = z.infer<typeof User>;

const EmailInput = z.string().trim().toLowerCase().pipe(z.string().email("E-mail inválido"));
const PasswordInput = z.string().min(8, "A senha precisa de ao menos 8 caracteres").max(200);

export const NewUser = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(200, "Nome muito longo"),
  email: EmailInput,
  password: PasswordInput,
  roleId: Id,
  inspectorId: Id.nullable().optional(),
});
export type NewUser = z.infer<typeof NewUser>;

/** Editing a user: password is optional (omit to keep the current one). */
export const UpdateUser = z.object({
  name: z.string().trim().min(1, "Informe o nome").max(200, "Nome muito longo"),
  email: EmailInput,
  roleId: Id,
  inspectorId: Id.nullable().optional(),
  isActive: z.boolean(),
  password: PasswordInput.optional(),
});
export type UpdateUser = z.infer<typeof UpdateUser>;

export const LoginRequest = z.object({
  email: EmailInput,
  password: z.string().min(1, "Informe a senha"),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

/** What /session/me returns: the logged-in user plus their resolved permission set. */
export const SessionInfo = z.object({
  user: User,
  permissions: z.array(Permission),
});
export type SessionInfo = z.infer<typeof SessionInfo>;

/** Header the web app sends its session token in (simpler than cookies to share
 * across the Vite dev server's origin during local development; swapped for an
 * httpOnly cookie is a drop-in change, not a reshape, if/when that's preferred). */
export const SESSION_HEADER = "x-inspev-session";
