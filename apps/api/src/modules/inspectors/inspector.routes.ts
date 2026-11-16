import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { NewInspector, UpdateInspector } from "@inspec/schema";
import { authService } from "../auth";
import * as service from "./inspector.service";

const idParam = z.object({ id: z.string().uuid() });

/**
 * HTTP surface for the inspectors module. Routes are defined with method
 * chaining so Hono can infer the type for the RPC client that web/mobile share.
 */
export const inspectorRoutes = new Hono()
  .get("/", async (c) => {
    return c.json(await service.listInspectors());
  })
  .post("/", zValidator("json", NewInspector), async (c) => {
    const created = await service.createInspector(c.req.valid("json"));
    return c.json(created, 201);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    return c.json(await service.getInspector(c.req.valid("param").id));
  })
  .put("/:id", zValidator("param", idParam), zValidator("json", UpdateInspector), async (c) => {
    const updated = await service.updateInspector(c.req.valid("param").id, c.req.valid("json"));
    return c.json(updated);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    await service.deleteInspector(c.req.valid("param").id);
    return c.body(null, 204);
  })
  // Device access (admin). These are open like the rest of the admin surface;
  // real web-user auth is separate, future work (see README roadmap).
  .post("/:id/enrollment", zValidator("param", idParam), async (c) => {
    return c.json(await authService.createEnrollment(c.req.valid("param").id), 201);
  })
  .post("/:id/revoke", zValidator("param", idParam), async (c) => {
    await authService.revoke(c.req.valid("param").id);
    return c.body(null, 204);
  });
