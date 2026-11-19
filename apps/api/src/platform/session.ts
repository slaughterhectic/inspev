import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { SESSION_HEADER, type Permission } from "@inspev/schema";
import { getSession } from "../modules/users/users.repo";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  roleId: string;
  roleName: string;
  inspectorId: string | null;
  permissions: Permission[];
};

/**
 * Validates the web session token (`x-inspev-session`) and attaches the user +
 * their role's resolved permissions to the context. This is the "very proper
 * user management" gate that was entirely missing from `hallas`'s admin
 * surface — every web route other than `/session/login` goes through this.
 */
export const requireSession = createMiddleware<{ Variables: { user: SessionUser } }>(async (c, next) => {
  const token = c.req.header(SESSION_HEADER);
  if (!token) throw new HTTPException(401, { message: "Missing session" });
  const session = await getSession(token);
  if (!session) throw new HTTPException(401, { message: "Invalid or expired session" });
  c.set("user", session);
  await next();
});

/**
 * Requires the session's role to carry a specific permission key. Routes check
 * a capability, never a role name, so a newly created persona (see the
 * "Access control" admin screen) is first-class, not a reskin of an existing
 * one — see packages/schema/src/permission.ts.
 */
export function requirePermission(permission: Permission) {
  return createMiddleware<{ Variables: { user: SessionUser } }>(async (c, next) => {
    const user = c.get("user");
    if (!user.permissions.includes(permission)) {
      throw new HTTPException(403, { message: `Missing permission: ${permission}` });
    }
    await next();
  });
}
