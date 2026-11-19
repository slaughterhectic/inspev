import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { NewNonConformity, UpdateNonConformity } from "@inspev/schema";
import { requireSession, requirePermission } from "../../platform/session";
import * as service from "./nonconformity.service";

const idParam = z.object({ id: z.string().uuid() });

export const nonconformityRoutes = new Hono()
  .use("*", requireSession)
  .get("/", requirePermission("nonconformities.view"), async (c) => c.json(await service.listAll()))
  .get("/:id", requirePermission("nonconformities.view"), zValidator("param", idParam), async (c) =>
    c.json(await service.getNonConformity(c.req.valid("param").id)),
  )
  .post("/", requirePermission("nonconformities.view"), zValidator("json", NewNonConformity), async (c) =>
    c.json(await service.createNonConformity(c.req.valid("json")), 201),
  )
  .put(
    "/:id",
    requirePermission("nonconformities.resolve"),
    zValidator("param", idParam),
    zValidator("json", UpdateNonConformity),
    async (c) => c.json(await service.updateNonConformity(c.req.valid("param").id, c.req.valid("json"))),
  );
