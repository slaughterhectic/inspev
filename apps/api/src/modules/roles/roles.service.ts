import { NotFoundError, ConflictError } from "../../platform/http";
import { GUARDED_PERMISSIONS, assertPermissionStaysHeld } from "../../platform/access-guard";
import { SEED_ROLES, type NewRole, type Role, type UpdateRole } from "@inspev/schema";
import * as repo from "./roles.repo";

/** Guards against editing/deleting a role in a way that would leave nobody
 * in the system able to manage users or roles at all (see access-guard.ts). */
async function assertRoleChangeKeepsAccessManageable(
  existing: Role,
  newPermissions: readonly string[] | null,
): Promise<void> {
  for (const permission of GUARDED_PERMISSIONS) {
    const hadIt = existing.permissions.includes(permission);
    const stillHasIt = newPermissions?.includes(permission) ?? false;
    if (hadIt && !stillHasIt) {
      const remaining = await repo.countActiveUsersWithPermission(permission, { excludeRoleId: existing.id });
      assertPermissionStaysHeld(permission, remaining);
    }
  }
}

export const listRoles = repo.listRoles;

export async function getRole(id: string): Promise<Role> {
  const role = await repo.findRole(id);
  if (!role) throw new NotFoundError("Role");
  return role;
}

export async function createRole(input: NewRole): Promise<Role> {
  if (await repo.findRoleByName(input.name)) throw new ConflictError("Já existe um perfil com esse nome");
  return repo.insertRole(input.name, input.permissions);
}

export async function updateRole(id: string, input: UpdateRole): Promise<Role> {
  const current = await getRole(id);
  const duplicate = await repo.findRoleByName(input.name);
  if (duplicate && duplicate.id !== id) throw new ConflictError("Já existe um perfil com esse nome");
  await assertRoleChangeKeepsAccessManageable(current, input.permissions);
  const updated = await repo.updateRole(id, input.name, input.permissions);
  if (!updated) throw new NotFoundError("Role");
  return updated;
}

export async function deleteRole(id: string): Promise<void> {
  const current = await getRole(id);
  await assertRoleChangeKeepsAccessManageable(current, null);
  const deleted = await repo.deleteRole(id);
  if (!deleted) throw new ConflictError("Perfis padrão não podem ser excluídos");
}

/**
 * Called once at boot (idempotent): makes sure the four starting personas
 * exist as ordinary rows, without overwriting permissions an admin already
 * customized on a role of the same name.
 */
export async function ensureSeedRoles(): Promise<void> {
  for (const seed of SEED_ROLES) {
    const existing = await repo.findRoleByName(seed.name);
    if (!existing) {
      await repo.insertRole(seed.name, seed.permissions);
    }
    await repo.markSystem(seed.name);
  }
}
