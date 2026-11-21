import { actorFrom, recordOsEvent } from "../../platform/audit";
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { SignLaudo, UpsertOrdemServicoLaudo } from "@inspev/schema";
import { requireSession, requirePermission } from "../../platform/session";
import * as service from "./laudo.service";
import { generateLaudoPdf } from "./laudo.pdf";

const osIdParam = z.object({ osId: z.string().uuid() });

export const laudoRoutes = new Hono()
  .use("*", requireSession)
  .get("/:osId", requirePermission("laudos.view"), zValidator("param", osIdParam), async (c) => {
    return c.json(await service.getLaudo(c.req.valid("param").osId));
  })
  .put(
    "/:osId",
    requirePermission("laudos.edit"),
    zValidator("param", osIdParam),
    zValidator("json", UpsertOrdemServicoLaudo),
    async (c) => {
      const view = await service.saveLaudo(c.req.valid("param").osId, c.req.valid("json"));
      await recordOsEvent(view.ordemServico.id, "laudo_editado", await actorFrom(c));
      return c.json(view);
    },
  )
  .put(
    "/:osId/signature",
    requirePermission("laudos.edit"),
    zValidator("param", osIdParam),
    zValidator("json", SignLaudo),
    async (c) => {
      const view = await service.signLaudo(c.req.valid("param").osId, c.req.valid("json"), c.get("user").name);
      await recordOsEvent(view.ordemServico.id, "assinada_rt", await actorFrom(c), { assinante: view.signatures.rt?.signerName, forma: "desenhada" });
      return c.json(view);
    },
  )
  .post(
    "/:osId/signature/rt/:inspectorId",
    requirePermission("laudos.edit"),
    zValidator("param", z.object({ osId: z.string().uuid(), inspectorId: z.string().uuid() })),
    async (c) => {
      const { osId, inspectorId } = c.req.valid("param");
      const view = await service.signLaudoAsRt(osId, inspectorId);
      await recordOsEvent(osId, "assinada_rt", await actorFrom(c), { assinante: view.signatures.rt?.signerName, forma: "assinatura cadastrada" });
      return c.json(view);
    },
  )
  .delete("/:osId/signature", requirePermission("laudos.edit"), zValidator("param", osIdParam), async (c) => {
    const view = await service.clearLaudoSignature(c.req.valid("param").osId);
    await recordOsEvent(view.ordemServico.id, "assinatura_rt_removida", await actorFrom(c));
    return c.json(view);
  })
  .get("/:osId/pdf", requirePermission("laudos.view"), zValidator("param", osIdParam), async (c) => {
    const pdf = await generateLaudoPdf(c.req.valid("param").osId);
    return c.body(new Uint8Array(pdf), 200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="laudo-${c.req.valid("param").osId}.pdf"`,
    });
  });
