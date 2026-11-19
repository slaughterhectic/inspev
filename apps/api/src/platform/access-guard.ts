import { ValidationError } from "./http";
import { PERMISSION_LABELS, type Permission } from "@inspev/schema";

/**
 * Permissions that gate the Access Control screen itself. Losing both would
 * lock every admin out of fixing it — nothing short of a direct DB edit could
 * recover. Guarded everywhere a role's permissions or a user's role/active
 * state can change (see roles.service.ts, users.service.ts).
 */
export const GUARDED_PERMISSIONS: readonly Permission[] = ["users.manage", "roles.manage"];

/**
 * Throws if `remainingHolders` is 0 for a permission that's about to be lost
 * — i.e. this change would leave nobody in the system able to grant it back.
 */
export function assertPermissionStaysHeld(permission: Permission, remainingHolders: number): void {
  if (remainingHolders > 0) return;
  throw new ValidationError(
    `Essa alteração removeria o último acesso a "${PERMISSION_LABELS[permission]}" do sistema — ninguém mais poderia restaurá-lo.`,
  );
}
