import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { AgendaConfig, DocumentoTipo, NewSolicitacao, RecusarSolicitacao, UpdateSolicitacao } from "@inspev/schema";
import { zHook } from "../../platform/http";
import { requirePermission, requireSession } from "../../platform/session";
import { actorFrom } from "../../platform/audit";
import { auditOsChange } from "../ordens-servico/ordem-servico.service";
import * as service from "./solicitacao.service";

const idParam = z.object({ id: z.string().uuid() });
const docParam = z.object({ id: z.string().uuid(), docId: z.string().uuid() });
const uploadQuery = z.object({ tipo: DocumentoTipo, nome: z.string().max(200).default("") });

/**
 * Tiny in-memory sliding-window limiter for the unauthenticated endpoints, keyed
 * by client IP (first X-Forwarded-For hop behind the proxy). Good enough for a
 * single API instance; it resets on restart, which is acceptable here.
 */
function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return createMiddleware(async (c, next) => {
    const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || c.req.header("x-real-ip") || "local";
    const now = Date.now();
    const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) throw new HTTPException(429, { message: "Muitas tentativas. Tente novamente mais tarde." });
    recent.push(now);
    hits.set(ip, recent);
    if (hits.size > 5000) hits.clear();
    await next();
  });
}

/**
 * Unauthenticated surface used by the public website: list free slots, create
 * a booking request, attach its documents with the one-time upload token.
 */
export const publicAgendaRoutes = new Hono()
  .get("/agenda/slots", rateLimit(120, 60_000), async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await service.listSlots());
  })
  .post("/solicitacoes", rateLimit(6, 60 * 60_000), zValidator("json", NewSolicitacao, zHook), async (c) => {
    return c.json(await service.createSolicitacao(c.req.valid("json")), 201);
  })
  .put(
    "/solicitacoes/:id/documentos",
    rateLimit(60, 60 * 60_000),
    zValidator("param", idParam),
    zValidator("query", uploadQuery),
    async (c) => {
      const { tipo, nome } = c.req.valid("query");
      const result = await service.attachDocumento(
        c.req.valid("param").id,
        c.req.header("x-upload-token"),
        tipo,
        nome,
        await c.req.arrayBuffer(),
      );
      return c.json(result, 201);
    },
  );

/** Back-office review inbox. Reception already holds os.view / os.create. */
export const solicitacaoRoutes = new Hono()
  .use("*", requireSession)
  .get("/", requirePermission("os.view"), async (c) => c.json(await service.listSolicitacoes()))
  .get("/contagem", requirePermission("os.view"), async (c) => c.json({ novas: await service.countNovas() }))
  .get("/agenda-config", requirePermission("os.view"), async (c) => c.json(await service.getAgendaConfig()))
  .put("/agenda-config", requirePermission("os.assign"), zValidator("json", AgendaConfig, zHook), async (c) => {
    return c.json(await service.saveAgendaConfig(c.req.valid("json")));
  })
  .get("/por-os/:id", requirePermission("os.view"), zValidator("param", idParam), async (c) => {
    const id = await service.findByOrdem(c.req.valid("param").id);
    return c.json(id ? await service.getSolicitacao(id) : null);
  })
  .get("/:id", requirePermission("os.view"), zValidator("param", idParam), async (c) => {
    return c.json(await service.getSolicitacao(c.req.valid("param").id));
  })
  .put("/:id", requirePermission("os.create"), zValidator("param", idParam), zValidator("json", UpdateSolicitacao, zHook), async (c) => {
    return c.json(await service.updateSolicitacao(c.req.valid("param").id, c.req.valid("json")));
  })
  .post("/:id/recusar", requirePermission("os.create"), zValidator("param", idParam), zValidator("json", RecusarSolicitacao, zHook), async (c) => {
    return c.json(await service.recusarSolicitacao(c.req.valid("param").id, c.req.valid("json").motivo));
  })
  .post("/:id/converter", requirePermission("os.create"), zValidator("param", idParam), async (c) => {
    const os = await service.converterSolicitacao(c.req.valid("param").id);
    await auditOsChange(null, os, await actorFrom(c));
    return c.json(os, 201);
  })
  .get("/:id/documentos/:docId", requirePermission("os.view"), zValidator("param", docParam), async (c) => {
    const { id, docId } = c.req.valid("param");
    const doc = await service.getDocumento(id, docId);
    return c.body(doc.body, 200, {
      "Content-Type": doc.contentType,
      ...(doc.size != null && { "Content-Length": String(doc.size) }),
      "Content-Disposition": `inline; filename="${encodeURIComponent(doc.nome)}"`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    });
  });
