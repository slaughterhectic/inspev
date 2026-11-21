import { actorFrom, recordOsEvent } from "../../platform/audit";
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { IssueCertificate } from "@inspev/schema";
import { requireSession, requirePermission } from "../../platform/session";
import { readPdf } from "../../platform/storage";
import { zHook } from "../../platform/http";
import * as service from "./certificate.service";

const idParam = z.object({ id: z.string().uuid() });

export const certificateRoutes = new Hono()
  .use("*", requireSession)
  .get("/", requirePermission("certificates.view"), async (c) => c.json(await service.listAll()))
  .post("/", requirePermission("certificates.issue"), zValidator("json", IssueCertificate, zHook), async (c) => {
    const cert = await service.issueCertificate(c.req.valid("json"));
    await recordOsEvent(cert.ordemServicoId, "certificado_emitido", await actorFrom(c), { tipo: cert.tipo, numero: cert.numero });
    return c.json(cert, 201);
  })
  .post("/:id/cancel", requirePermission("certificates.issue"), zValidator("param", idParam), async (c) => {
    const cert = await service.cancelCertificate(c.req.valid("param").id);
    await recordOsEvent(cert.ordemServicoId, "certificado_cancelado", await actorFrom(c), { tipo: cert.tipo, numero: cert.numero });
    return c.json(cert);
  })
  .get("/:id/pdf", requirePermission("certificates.view"), zValidator("param", idParam), async (c) => {
    const pdfPath = await service.getCertificatePdfPath(c.req.valid("param").id);
    const file = readPdf(pdfPath);
    return c.body(file.stream(), 200, {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pdfPath}"`,
    });
  });
