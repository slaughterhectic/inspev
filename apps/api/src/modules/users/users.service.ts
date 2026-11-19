import { NotFoundError, ConflictError, ValidationError } from "../../platform/http";
import { config } from "../../platform/config";
import { generateSecret, hashPassword, verifyPassword } from "../../platform/tokens";
import { assertLoginAllowed, recordLoginFailure, recordLoginSuccess } from "../../platform/login-throttle";
import { GUARDED_PERMISSIONS, assertPermissionStaysHeld } from "../../platform/access-guard";
import type { LoginRequest, NewUser, SessionInfo, UpdateUser, User } from "@inspev/schema";
import { SEED_ROLES } from "@inspev/schema";
import * as repo from "./users.repo";
import * as rolesRepo from "../roles/roles.repo";

/**
 * Guards against deactivating/deleting/reassigning the last active user who
 * holds a guarded permission (`users.manage`/`roles.manage`) — see
 * access-guard.ts. `nextState: null` means "this user is being deleted."
 */
async function assertUserChangeKeepsAccessManageable(
  userId: string,
  nextState: { isActive: boolean; roleId: string } | null,
): Promise<void> {
  const current = await repo.findUser(userId);
  if (!current || !current.isActive) return; // wasn't contributing access anyway
  const currentRole = await rolesRepo.findRole(current.roleId);
  const nextRole = nextState ? await rolesRepo.findRole(nextState.roleId) : null;

  for (const permission of GUARDED_PERMISSIONS) {
    const currentlyHolds = currentRole?.permissions.includes(permission) ?? false;
    if (!currentlyHolds) continue;
    const willStillHold = nextState ? nextState.isActive && (nextRole?.permissions.includes(permission) ?? false) : false;
    if (willStillHold) continue;
    const remaining = await rolesRepo.countActiveUsersWithPermission(permission, { excludeUserId: userId });
    assertPermissionStaysHeld(permission, remaining);
  }
}

export const listUsers = repo.listUsers;

export async function getUser(id: string): Promise<User> {
  const user = await repo.findUser(id);
  if (!user) throw new NotFoundError("User");
  return user;
}

export async function createUser(input: NewUser): Promise<User> {
  if (await repo.findUserByEmail(input.email)) throw new ConflictError("Já existe um usuário com esse e-mail");
  const passwordHash = await hashPassword(input.password);
  return repo.insertUser({
    name: input.name,
    email: input.email,
    passwordHash,
    roleId: input.roleId,
    inspectorId: input.inspectorId ?? null,
  });
}

export async function updateUser(id: string, input: UpdateUser): Promise<User> {
  await getUser(id);
  const existing = await repo.findUserByEmail(input.email);
  if (existing && existing.id !== id) throw new ConflictError("Já existe um usuário com esse e-mail");
  await assertUserChangeKeepsAccessManageable(id, { isActive: input.isActive, roleId: input.roleId });
  const passwordHash = input.password ? await hashPassword(input.password) : undefined;
  const updated = await repo.updateUser(id, {
    name: input.name,
    email: input.email,
    roleId: input.roleId,
    inspectorId: input.inspectorId ?? null,
    isActive: input.isActive,
    passwordHash,
  });
  if (!updated) throw new NotFoundError("User");
  return updated;
}

export async function deleteUser(id: string): Promise<void> {
  await getUser(id);
  await assertUserChangeKeepsAccessManageable(id, null);
  await repo.deleteUser(id);
}

export async function login(input: LoginRequest): Promise<{ token: string; session: SessionInfo }> {
  assertLoginAllowed(input.email);

  const found = await repo.findUserByEmail(input.email);
  if (!found || !found.isActive) {
    recordLoginFailure(input.email);
    throw new ValidationError("E-mail ou senha inválidos");
  }
  const ok = await verifyPassword(input.password, found.passwordHash);
  if (!ok) {
    recordLoginFailure(input.email);
    throw new ValidationError("E-mail ou senha inválidos");
  }
  recordLoginSuccess(input.email);

  const token = generateSecret();
  const expiresAt = new Date(Date.now() + config.auth.sessionTtlDays * 24 * 60 * 60 * 1000);
  await repo.createSession(found.id, token, expiresAt);
  await repo.touchLastLogin(found.id);

  const role = await rolesRepo.findRole(found.roleId);
  const { passwordHash: _omit, ...user } = found;
  return { token, session: { user, permissions: role?.permissions ?? [] } };
}

export async function logout(token: string): Promise<void> {
  await repo.deleteSession(token);
}

export const getSession = repo.getSession;

/**
 * Called once at boot (idempotent): if no web user exists yet, creates a
 * default Administrador account so there's a way into the "very proper user
 * management" screens at all. Credentials come from env if set, otherwise a
 * random password is generated and printed to the server log exactly once.
 */
export async function ensureBootstrapAdmin(): Promise<void> {
  if ((await repo.countUsers()) > 0) return;

  const adminRole = await rolesRepo.findRoleByName(SEED_ROLES[0]!.name); // "Administrador"
  if (!adminRole) throw new Error("Seed roles must be created before the bootstrap admin");

  const email = process.env.ADMIN_EMAIL ?? "admin@inspev.local";
  const password = process.env.ADMIN_PASSWORD ?? generateSecret(9);
  const passwordHash = await hashPassword(password);
  await repo.insertUser({ name: "Administrador", email, passwordHash, roleId: adminRole.id, inspectorId: null });

  console.log("─".repeat(60));
  console.log("No web users existed — created a bootstrap Administrador account:");
  console.log(`  email:    ${email}`);
  console.log(`  password: ${password}`);
  console.log("Log in and create real accounts from the Access Control screen.");
  console.log("─".repeat(60));
}
