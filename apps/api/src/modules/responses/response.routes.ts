import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { NewChecklistResponse } from "@inspec/schema";
import { deviceAuth } from "../auth";
import { zHook } from "../../platform/http";
import * as service from "./response.service";

const idParam = z.object({ id: z.string().uuid() });
const listQuery = z.object({
  templateId: z.string().uuid().optional(),
  limit: z.coerce.number().int().positive().max(500).optional(),
});
const photoUploadParam = z.object({
  responseId: z.string().uuid(),
  questionId: z.string().uuid(),
});
const photoDownloadParam = z.object({
  responseId: z.string().uuid(),
  file: z.string().regex(/^[0-9a-f-]{36}\.(jpg|png|webp)$/),
});

export const responseRoutes = new Hono()
  .get("/", zValidator("query", listQuery), async (c) => {
    return c.json(await service.listResponses(c.req.valid("query")));
  })
  // Writes require a valid device token; the inspector is taken from it, never
  // from the request body. Reads stay open for the web dashboard.
  .post("/", deviceAuth, zValidator("json", NewChecklistResponse, zHook), async (c) => {
    const { response, created } = await service.ingestResponse(c.req.valid("json"), c.get("inspectorId"));
    return c.json(response, created ? 201 : 200);
  })
  .put("/:responseId/photos/:questionId", deviceAuth, zValidator("param", photoUploadParam), async (c) => {
    const { responseId, questionId } = c.req.valid("param");
    const result = await service.storePhoto(
      responseId,
      questionId,
      c.req.header("content-type"),
      await c.req.arrayBuffer(),
    );
    return c.json(result, 201);
  })
  .get("/:responseId/photos/:file", zValidator("param", photoDownloadParam), async (c) => {
    const { responseId, file } = c.req.valid("param");
    const photo = await service.getPhoto(`${responseId}/${file}`);
    return c.body(photo.stream(), 200, {
      "Content-Type": photo.type || "application/octet-stream",
      "Content-Length": String(photo.size),
      "Cache-Control": "private, max-age=3600",
    });
  })
  .get("/:id", zValidator("param", idParam), async (c) => {
    return c.json(await service.getResponse(c.req.valid("param").id));
  });
