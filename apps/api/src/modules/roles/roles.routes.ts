import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { NewRole, UpdateRole } from "@inspev/schema";
import { zHook } from "../../platform/http";
import { requireSession, requirePermission } from "../../platform/session";
import * as service from "./roles.service";

export const roleRoutes = new Hono()
  .use("*", requireSession)
  .get("/", requirePermission("roles.manage"), async (c) => c.json(await service.listRoles()))
  .get("/:id", requirePermission("roles.manage"), async (c) => c.json(await service.getRole(c.req.param("id"))))
  .post("/", requirePermission("roles.manage"), zValidator("json", NewRole, zHook), async (c) =>
    c.json(await service.createRole(c.req.valid("json")), 201),
  )
  .put("/:id", requirePermission("roles.manage"), zValidator("json", UpdateRole, zHook), async (c) =>
    c.json(await service.updateRole(c.req.param("id"), c.req.valid("json"))),
  )
  .delete("/:id", requirePermission("roles.manage"), async (c) => {
    await service.deleteRole(c.req.param("id"));
    return c.body(null, 204);
  });
