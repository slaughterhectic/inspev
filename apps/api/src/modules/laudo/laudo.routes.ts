import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { UpsertOrdemServicoLaudo } from "@inspec/schema";
import { zHook } from "../../platform/http";
import * as service from "./laudo.service";

const osParam = z.object({ osId: z.string().uuid() });
const linkParam = z.object({ osId: z.string().uuid(), responseId: z.string().uuid() });

/**
 * Laudo surface, keyed by the service order. Reads assemble the renderer-agnostic
 * model; the PUT saves blocos A/C/D; the response link points the laudo at the
 * inspection that fulfils the OS. Open like the rest of the admin surface (web
 * auth is still future work).
 */
export const laudoRoutes = new Hono()
  .get("/:osId", zValidator("param", osParam), async (c) => {
    return c.json(await service.getLaudo(c.req.valid("param").osId));
  })
  .put("/:osId", zValidator("param", osParam), zValidator("json", UpsertOrdemServicoLaudo, zHook), async (c) => {
    return c.json(await service.saveLaudo(c.req.valid("param").osId, c.req.valid("json")));
  })
  .put("/:osId/response/:responseId", zValidator("param", linkParam), async (c) => {
    const { osId, responseId } = c.req.valid("param");
    return c.json(await service.linkResponse(osId, responseId));
  });
