import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { AssignOrdemServico, NewOrdemServico, UpdateOrdemServico } from "@inspec/schema";
import { deviceAuth } from "../auth";
import * as service from "./ordem-servico.service";

const idParam = z.object({ id: z.string().uuid() });

/**
 * HTTP surface for the service-orders module. Routes are defined with method
 * chaining so Hono can infer the type for the RPC client that web/mobile share.
 * The admin surface is open (real web-user auth is future work); `/assigned` is
 * the one device-facing read, guarded by the device token so an inspector only
 * ever sees their own work.
 */
export const ordemServicoRoutes = new Hono()
  .get("/", async (c) => {
    return c.json(await service.listOrdens());
  })
  // Must precede `/:id` so it isn't captured as an id. Returns the OSes assigned
  // to the device's inspector (taken from the token, never the request).
  .get("/assigned", deviceAuth, async (c) => {
    return c.json(await service.listAssigned(c.get("inspectorId")));
  })
  .post("/", zValidator("json", NewOrdemServico), async (c) => {
    const created = await service.createOrdem(c.req.valid("json"));
    return c.json(created, 201);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    return c.json(await service.getOrdem(c.req.valid("param").id));
  })
  .put("/:id", zValidator("param", idParam), zValidator("json", UpdateOrdemServico), async (c) => {
    const updated = await service.updateOrdem(c.req.valid("param").id, c.req.valid("json"));
    return c.json(updated);
  })
  .post("/:id/atribuir", zValidator("param", idParam), zValidator("json", AssignOrdemServico), async (c) => {
    const assigned = await service.atribuirOrdem(c.req.valid("param").id, c.req.valid("json"));
    return c.json(assigned);
  })
  .delete("/:id", zValidator("param", idParam), async (c) => {
    await service.deleteOrdem(c.req.valid("param").id);
    return c.body(null, 204);
  });
