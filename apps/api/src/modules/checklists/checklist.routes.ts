import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { NewChecklistTemplate, UpdateChecklistTemplate } from "@inspec/schema";
import * as service from "./checklist.service";

const idParam = z.object({ id: z.string().uuid() });

/**
 * HTTP surface for the checklists module. Routes are defined with method
 * chaining so Hono can infer the type for the RPC client that web/mobile share.
 */
export const checklistRoutes = new Hono()
  .get("/", async (c) => {
    return c.json(await service.listTemplates());
  })
  .post("/", zValidator("json", NewChecklistTemplate), async (c) => {
    const created = await service.createTemplate(c.req.valid("json"));
    return c.json(created, 201);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    return c.json(await service.getTemplate(c.req.valid("param").id));
  })
  .put("/:id", zValidator("param", idParam), zValidator("json", UpdateChecklistTemplate), async (c) => {
    const updated = await service.updateTemplate(c.req.valid("param").id, c.req.valid("json"));
    return c.json(updated);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    await service.deleteTemplate(c.req.valid("param").id);
    return c.body(null, 204);
  });
