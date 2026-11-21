import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { NewInspector, SignatureDrawing, UpdateInspector } from "@inspev/schema";
import { NotFoundError } from "../../platform/http";
import { findInspectorSignatureOnFile, setInspectorSignature } from "./inspector.repo";
import { requireSession, requirePermission } from "../../platform/session";
import { authService } from "../auth";
import * as service from "./inspector.service";

const idParam = z.object({ id: z.string().uuid() });

/**
 * HTTP surface for the inspectors module. Reads are open to any logged-in web
 * user (every screen that assigns/claims work needs the directory); writes and
 * device-access actions require `inspectors.manage` — unlike `hallas`, where
 * this whole surface was open with no login at all.
 */
export const inspectorRoutes = new Hono()
  .use("*", requireSession)
  .get("/", async (c) => {
    return c.json(await service.listInspectors());
  })
  .post("/", requirePermission("inspectors.manage"), zValidator("json", NewInspector), async (c) => {
    const created = await service.createInspector(c.req.valid("json"));
    return c.json(created, 201);
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    return c.json(await service.getInspector(c.req.valid("param").id));
  })
  .put(
    "/:id",
    requirePermission("inspectors.manage"),
    zValidator("param", idParam),
    zValidator("json", UpdateInspector),
    async (c) => {
      const updated = await service.updateInspector(c.req.valid("param").id, c.req.valid("json"));
      return c.json(updated);
    },
  )
  .delete("/:id", requirePermission("inspectors.manage"), zValidator("param", idParam), async (c) => {
    await service.deleteInspector(c.req.valid("param").id);
    return c.body(null, 204);
  })
  // Signature on file: drawn or uploaded once by the admin, printed on laudos.
  .get("/:id/signature", zValidator("param", idParam), async (c) => {
    return c.json({ signature: await findInspectorSignatureOnFile(c.req.valid("param").id) });
  })
  .put(
    "/:id/signature",
    requirePermission("inspectors.manage"),
    zValidator("param", idParam),
    zValidator("json", SignatureDrawing),
    async (c) => {
      if (!(await setInspectorSignature(c.req.valid("param").id, c.req.valid("json")))) throw new NotFoundError("Inspector");
      return c.body(null, 204);
    },
  )
  .delete("/:id/signature", requirePermission("inspectors.manage"), zValidator("param", idParam), async (c) => {
    if (!(await setInspectorSignature(c.req.valid("param").id, null))) throw new NotFoundError("Inspector");
    return c.body(null, 204);
  })
  .post(
    "/:id/enrollment",
    requirePermission("inspectors.manage"),
    zValidator("param", idParam),
    async (c) => {
      return c.json(await authService.createEnrollment(c.req.valid("param").id), 201);
    },
  )
  .post(
    "/:id/revoke",
    requirePermission("inspectors.manage"),
    zValidator("param", idParam),
    async (c) => {
      await authService.revoke(c.req.valid("param").id);
      return c.body(null, 204);
    },
  );
