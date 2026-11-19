import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { SESSION_HEADER } from "@inspev/schema";
import { authService } from "../modules/auth";
import { getSession } from "../modules/users/users.repo";
import type { SessionUser } from "./session";

export type DualAuthVars = { inspectorId?: string; user?: SessionUser };

/**
 * Accepts either a paired-device Bearer token *or* a logged-in web session —
 * the same inspection-filling/queue endpoints must work from the offline-first
 * mobile app (device token) and from an inspector logging into the web app
 * directly (session), per the "both can be web or mobile" requirement. Routes
 * that need the acting inspector's id (not just "is someone authenticated")
 * should call `resolveInspectorId(c)` after this.
 */
export const deviceOrSessionAuth = createMiddleware<{ Variables: DualAuthVars }>(async (c, next) => {
  const bearer = c.req.header("Authorization");
  if (bearer?.startsWith("Bearer ")) {
    const result = await authService.authenticate(bearer.slice(7).trim());
    if (!result.ok) return c.json({ message: "Acesso indisponível.", reason: result.reason }, 401);
    c.set("inspectorId", result.inspectorId);
    return next();
  }
  const token = c.req.header(SESSION_HEADER);
  const session = token ? await getSession(token) : null;
  if (!session) return c.json({ message: "Missing or invalid session" }, 401);
  c.set("user", session);
  return next();
});

/**
 * Resolves the acting inspector's id from whichever half of `deviceOrSessionAuth`
 * matched: a paired device carries it directly; a web session carries it only
 * if that user account is linked to an inspector record (`users.inspectorId`).
 * Throws 403 otherwise (e.g. an Admin/Reception user with no field identity).
 */
export function resolveInspectorId(c: { get(key: "inspectorId"): string | undefined; get(key: "user"): SessionUser | undefined }): string {
  const direct = c.get("inspectorId");
  if (direct) return direct;
  const inspectorId = c.get("user")?.inspectorId;
  if (!inspectorId) {
    throw new HTTPException(403, { message: "Esta conta não está associada a um inspetor." });
  }
  return inspectorId;
}
