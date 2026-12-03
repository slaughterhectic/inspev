import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { ArrangeFila, AssignOrdemServico, ClaimOrdemServico, NewOrdemServico, RescheduleOrdem, SetPrioridade, UpdateOrdemServico } from "@inspev/schema";
import { actorFrom, listOsEvents, recordOsEvent } from "../../platform/audit";
import { requireSession, requirePermission } from "../../platform/session";
import { deviceOrSessionAuth, resolveInspectorId } from "../../platform/dual-auth";
import * as service from "./ordem-servico.service";

const idParam = z.object({ id: z.string().uuid() });

/**
 * HTTP surface for the service-orders module. `/assigned` and `/:id/claim` are
 * the inspector-facing routes — reachable from a paired device *or* a logged-in
 * web session (web "inspector mode"), per `deviceOrSessionAuth`. Everything
 * else is the back-office surface, gated by `os.*` permissions — unlike
 * `hallas`, where this whole module had no login requirement at all.
 */
export const ordemServicoRoutes = new Hono()
  // Must precede `/:id` so it isn't captured as an id.
  .get("/assigned", deviceOrSessionAuth, async (c) => {
    return c.json(await service.listAssigned(resolveInspectorId(c)));
  })
  .post(
    "/:id/claim",
    deviceOrSessionAuth,
    zValidator("param", idParam),
    zValidator("json", ClaimOrdemServico.partial()),
    async (c) => {
      const inspetorId = c.req.valid("json").inspetorId ?? resolveInspectorId(c);
      const before = await service.getOrdem(c.req.valid("param").id);
      const assigned = await service.claimOrdem(c.req.valid("param").id, { inspetorId });
      if (before.inspetorId !== assigned.inspetorId) await recordOsEvent(assigned.id, "assumida", await actorFrom(c));
      return c.json(assigned);
    },
  )
  .post("/:id/start", deviceOrSessionAuth, zValidator("param", idParam), async (c) => {
    const { ordem, started } = await service.startInspection(c.req.valid("param").id, resolveInspectorId(c));
    if (started) await recordOsEvent(ordem.id, "inspecao_iniciada", await actorFrom(c));
    return c.json(ordem);
  })
  .get("/", requireSession, requirePermission("os.view"), async (c) => c.json(await service.listOrdens()))
  .post(
    "/",
    requireSession,
    requirePermission("os.create"),
    zValidator("json", NewOrdemServico),
    async (c) => {
      const created = await service.createOrdem(c.req.valid("json"));
      await service.auditOsChange(null, created, await actorFrom(c));
      return c.json(created, 201);
    },
  )
  .get("/:id", requireSession, requirePermission("os.view"), zValidator("param", idParam), async (c) => {
    return c.json(await service.getOrdem(c.req.valid("param").id));
  })
  // Must precede `PUT /:id`, which would take "fila" for an id.
  .put("/fila", requireSession, requirePermission("os.assign"), zValidator("json", ArrangeFila), async (c) => {
    const { inspetorId, ordemIds } = c.req.valid("json");
    return c.json(await service.arrangeFila(inspetorId, ordemIds, await actorFrom(c)));
  })
  .put(
    "/:id",
    requireSession,
    requirePermission("os.create"),
    zValidator("param", idParam),
    zValidator("json", UpdateOrdemServico),
    async (c) => {
      const before = await service.getOrdem(c.req.valid("param").id);
      const updated = await service.updateOrdem(c.req.valid("param").id, c.req.valid("json"));
      await service.auditOsChange(before, updated, await actorFrom(c), { edited: true });
      return c.json(updated);
    },
  )
  .post(
    "/:id/atribuir",
    requireSession,
    requirePermission("os.assign"),
    zValidator("param", idParam),
    zValidator("json", AssignOrdemServico),
    async (c) => {
      const before = await service.getOrdem(c.req.valid("param").id);
      const assigned = await service.atribuirOrdem(c.req.valid("param").id, c.req.valid("json"));
      await service.auditOsChange(before, assigned, await actorFrom(c));
      return c.json(assigned);
    },
  )
  .post(
    "/:id/unassign",
    requireSession,
    requirePermission("os.assign"),
    zValidator("param", idParam),
    async (c) => {
      const before = await service.getOrdem(c.req.valid("param").id);
      const updated = await service.unassignOrdem(c.req.valid("param").id);
      await service.auditOsChange(before, updated, await actorFrom(c));
      return c.json(updated);
    },
  )
  .put(
    "/:id/prioridade",
    requireSession,
    requirePermission("os.assign"),
    zValidator("param", idParam),
    zValidator("json", SetPrioridade),
    async (c) => {
      const before = await service.getOrdem(c.req.valid("param").id);
      const updated = await service.setPrioridade(c.req.valid("param").id, c.req.valid("json").prioridade);
      await service.auditOsChange(before, updated, await actorFrom(c));
      return c.json(updated);
    },
  )
  .get("/:id/events", requireSession, requirePermission("os.view"), zValidator("param", idParam), async (c) => {
    return c.json(await listOsEvents(c.req.valid("param").id));
  })
  .post(
    "/:id/reschedule",
    requireSession,
    requirePermission("os.assign"),
    zValidator("param", idParam),
    zValidator("json", RescheduleOrdem),
    async (c) => {
      const before = await service.getOrdem(c.req.valid("param").id);
      const updated = await service.rescheduleOrdem(c.req.valid("param").id, c.req.valid("json"));
      await service.auditOsChange(before, updated, await actorFrom(c));
      return c.json(updated);
    },
  )
  .delete(
    "/:id",
    requireSession,
    requirePermission("os.assign"),
    zValidator("param", idParam),
    async (c) => {
      await service.deleteOrdem(c.req.valid("param").id);
      return c.body(null, 204);
    },
  );
