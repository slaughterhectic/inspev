import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { LoginRequest, SESSION_HEADER } from "@inspev/schema";
import { zHook } from "../../platform/http";
import { requireSession } from "../../platform/session";
import * as service from "./users.service";

/**
 * Web login. Deliberately a bearer-style token in a custom header (not a
 * cookie) for MVP simplicity across the Vite dev server's separate origin —
 * swapping it for an httpOnly cookie later changes only where the token is
 * read from, not this shape.
 */
export const sessionRoutes = new Hono()
  .post("/login", zValidator("json", LoginRequest, zHook), async (c) => {
    const { token, session } = await service.login(c.req.valid("json"));
    return c.json({ token, ...session });
  })
  .post("/logout", requireSession, async (c) => {
    const token = c.req.header(SESSION_HEADER)!;
    await service.logout(token);
    return c.body(null, 204);
  })
  .get("/me", requireSession, async (c) => {
    const session = c.get("user");
    const user = await service.getUser(session.id);
    return c.json({ user, permissions: session.permissions });
  });
