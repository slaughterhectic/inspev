import { actorFrom, recordOsEvent } from "../../platform/audit";
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { NewChecklistResponse } from "@inspev/schema";
import { requireSession, requirePermission } from "../../platform/session";
import { deviceOrSessionAuth, resolveInspectorId } from "../../platform/dual-auth";
import { zHook } from "../../platform/http";
import * as service from "./response.service";

const idParam = z.object({ id: z.string().uuid() });
const listQuery = z.object({
  templateId: z.string().uuid().optional(),
  limit: z.coerce.number().int().positive().max(500).optional(),
});
// The upload URL's slot segment is the question's photoSlots *index* (a plain
// digit), not the human-readable label — the label travels only in the answer
// payload (`Answer.photos[].slot`), so the URL never has to carry/encode
// free-text like "Visão geral".
const photoUploadParam = z.object({
  responseId: z.string().uuid(),
  questionId: z.string().uuid(),
  slot: z.string().regex(/^[0-9]+$/),
});
const photoDownloadParam = z.object({
  responseId: z.string().uuid(),
  questionId: z.string().uuid(),
  file: z.string().regex(/^[0-9]+\.(jpg|png|webp)$/),
});

/**
 * HTTP surface for the responses module. Writes (submitting an inspection,
 * uploading its photos) go through `deviceOrSessionAuth` — reachable from a
 * paired mobile device *or* a logged-in web-inspector session — with the
 * acting inspector always resolved server-side, never from the request body.
 * Reads of the back-office list/detail require `responses.view`.
 */
export const responseRoutes = new Hono()
  .get("/", requireSession, requirePermission("responses.view"), zValidator("query", listQuery), async (c) => {
    return c.json(await service.listResponses(c.req.valid("query")));
  })
  .post("/", deviceOrSessionAuth, zValidator("json", NewChecklistResponse, zHook), async (c) => {
    const input = c.req.valid("json");
    const { response, created } = await service.ingestResponse(input, resolveInspectorId(c));
    if (created && response.ordemServicoId) {
      await recordOsEvent(response.ordemServicoId, "inspecao_enviada", await actorFrom(c), {
        resultado: input.answers.some((a) => a.value === "nao_conforme") ? "reprovada" : "aprovada",
        itens: input.answers.length,
        assinatura: input.inspectorSignature ? "desenhada no aparelho" : "cadastrada / ausente",
      });
    }
    return c.json(response, created ? 201 : 200);
  })
  .put(
    "/:responseId/photos/:questionId/:slot",
    deviceOrSessionAuth,
    zValidator("param", photoUploadParam),
    async (c) => {
      const { responseId, questionId, slot } = c.req.valid("param");
      const result = await service.storePhoto(
        responseId,
        questionId,
        slot,
        c.req.header("content-type"),
        await c.req.arrayBuffer(),
      );
      return c.json(result, 201);
    },
  )
  .get(
    "/:responseId/photos/:questionId/:file",
    deviceOrSessionAuth,
    zValidator("param", photoDownloadParam),
    async (c) => {
      const { responseId, questionId, file } = c.req.valid("param");
      const photo = await service.getPhoto(`${responseId}/${questionId}/${file}`);
      return c.body(photo.body, 200, {
        "Content-Type": photo.contentType || "application/octet-stream",
        ...(photo.size != null && { "Content-Length": String(photo.size) }),
        "Cache-Control": "private, max-age=3600",
      });
    },
  )
  .get("/:id", requireSession, requirePermission("responses.view"), zValidator("param", idParam), async (c) => {
    return c.json(await service.getResponse(c.req.valid("param").id));
  });
