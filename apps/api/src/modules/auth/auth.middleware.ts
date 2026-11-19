import { createMiddleware } from "hono/factory";
import * as service from "./auth.service";

/**
 * Requires a valid device token (Bearer). Attaches the resolved `inspectorId` to
 * the context so handlers stamp inspections server-side. On failure it returns
 * 401 with a `reason` so the app can tell "re-pair" (expired/invalid) from
 * "revoked by the back office" and react accordingly.
 */
export const deviceAuth = createMiddleware<{ Variables: { inspectorId: string } }>(
  async (c, next) => {
    const header = c.req.header("Authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) {
      return c.json({ message: "Autenticação necessária.", reason: "invalid" }, 401);
    }

    const result = await service.authenticate(token);
    if (!result.ok) {
      return c.json({ message: "Acesso indisponível.", reason: result.reason }, 401);
    }

    c.set("inspectorId", result.inspectorId);
    await next();
  },
);
