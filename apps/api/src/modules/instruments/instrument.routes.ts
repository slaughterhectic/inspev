import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { ConflictError, NotFoundError } from "../../platform/http";
import { NewInstrument, UpdateInstrument } from "@inspev/schema";
import { requireSession, requirePermission } from "../../platform/session";
import * as repo from "./instrument.repo";

const idParam = z.object({ id: z.string().uuid() });

function rethrowUnique(e: unknown): never {
  if ((e as { code?: string })?.code === "23505") throw new ConflictError("Já existe um instrumento com esse código.");
  throw e;
}

export const instrumentRoutes = new Hono()
  .use("*", requireSession)
  .get("/", async (c) => c.json(await repo.listInstruments()))
  .post("/", requirePermission("instruments.manage"), zValidator("json", NewInstrument), async (c) => {
    try {
      return c.json(await repo.insertInstrument(c.req.valid("json")), 201);
    } catch (e) {
      rethrowUnique(e);
    }
  })
  .put(
    "/:id",
    requirePermission("instruments.manage"),
    zValidator("param", idParam),
    zValidator("json", UpdateInstrument),
    async (c) => {
      let updated;
      try {
        updated = await repo.updateInstrument(c.req.valid("param").id, c.req.valid("json"));
      } catch (e) {
        rethrowUnique(e);
      }
      if (!updated) throw new NotFoundError("Instrument");
      return c.json(updated);
    },
  )
  .delete("/:id", requirePermission("instruments.manage"), zValidator("param", idParam), async (c) => {
    const deleted = await repo.deleteInstrument(c.req.valid("param").id);
    if (!deleted) throw new NotFoundError("Instrument");
    return c.body(null, 204);
  });
