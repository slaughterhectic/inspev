import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { NewChecklistTemplate, UpdateChecklistTemplate } from "@inspev/schema";
import { requireSession, requirePermission } from "../../platform/session";
import { deviceOrSessionAuth as readAuth } from "../../platform/dual-auth";
import * as service from "./checklist.service";

const idParam = z.object({ id: z.string().uuid() });

/**
 * HTTP surface for the checklists module. Reads are reachable by either a
 * logged-in web user or a paired device — mobile/web-inspector-mode needs to
 * pull template definitions to render the fill wizard, same as every other
 * persona needs to browse them. Only authoring (`templates.edit`) is gated.
 */

export const checklistRoutes = new Hono()
  .get("/", readAuth, async (c) => {
    return c.json(await service.listTemplates());
  })
  .get("/library", requireSession, requirePermission("templates.view"), async (c) => {
    return c.json(await service.listLibrary());
  })
  .post("/library/import-all", requireSession, requirePermission("templates.edit"), async (c) => {
    return c.json(await service.importAllFromLibrary());
  })
  .post(
    "/library/:key/import",
    requireSession,
    requirePermission("templates.edit"),
    zValidator("param", z.object({ key: z.string().min(1).max(80) })),
    async (c) => {
      return c.json(await service.importFromLibrary(c.req.valid("param").key), 201);
    },
  )
  .post(
    "/",
    requireSession,
    requirePermission("templates.edit"),
    zValidator("json", NewChecklistTemplate),
    async (c) => {
      const created = await service.createTemplate(c.req.valid("json"));
      return c.json(created, 201);
    },
  )
  .get("/:id/pdf", requireSession, requirePermission("templates.view"), zValidator("param", idParam), async (c) => {
    const pdf = await service.previewTemplatePdf(c.req.valid("param").id);
    return c.body(new Uint8Array(pdf), 200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="checklist-${c.req.valid("param").id}.pdf"`,
    });
  })
  .post(
    "/:id/duplicate",
    requireSession,
    requirePermission("templates.edit"),
    zValidator("param", idParam),
    async (c) => {
      return c.json(await service.duplicateTemplate(c.req.valid("param").id), 201);
    },
  )
  .get("/:id/usage", requireSession, requirePermission("templates.view"), zValidator("param", idParam), async (c) => {
    return c.json(await service.templateUsage(c.req.valid("param").id));
  })
  .get("/:id", readAuth, zValidator("param", idParam), async (c) => {
    return c.json(await service.getTemplate(c.req.valid("param").id));
  })
  .put(
    "/:id",
    requireSession,
    requirePermission("templates.edit"),
    zValidator("param", idParam),
    zValidator("json", UpdateChecklistTemplate),
    async (c) => {
      const updated = await service.updateTemplate(c.req.valid("param").id, c.req.valid("json"));
      return c.json(updated);
    },
  )
  .delete(
    "/:id",
    requireSession,
    requirePermission("templates.edit"),
    zValidator("param", idParam),
    async (c) => {
      await service.deleteTemplate(c.req.valid("param").id);
      return c.body(null, 204);
    },
  );
