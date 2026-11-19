import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { NewUser, UpdateUser } from "@inspev/schema";
import { zHook } from "../../platform/http";
import { requireSession, requirePermission } from "../../platform/session";
import * as service from "./users.service";

const idParam = z.object({ id: z.string().uuid() });

export const userRoutes = new Hono()
  .use("*", requireSession, requirePermission("users.manage"))
  .get("/", async (c) => c.json(await service.listUsers()))
  .get("/:id", zValidator("param", idParam), async (c) => c.json(await service.getUser(c.req.valid("param").id)))
  .post("/", zValidator("json", NewUser, zHook), async (c) => c.json(await service.createUser(c.req.valid("json")), 201))
  .put("/:id", zValidator("param", idParam), zValidator("json", UpdateUser, zHook), async (c) =>
    c.json(await service.updateUser(c.req.valid("param").id, c.req.valid("json"))),
  )
  .delete("/:id", zValidator("param", idParam), async (c) => {
    await service.deleteUser(c.req.valid("param").id);
    return c.body(null, 204);
  });
