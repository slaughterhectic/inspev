import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { NewGovSubmission, UpdateGovSubmission } from "@inspev/schema";
import { NotFoundError } from "../../platform/http";
import { requireSession, requirePermission } from "../../platform/session";
import * as repo from "./gov-submission.repo";

const idParam = z.object({ id: z.string().uuid() });
const osIdQuery = z.object({ ordemServicoId: z.string().uuid() });

/**
 * ANTT/SISCSV hand-off stub. Defaults to `manual` mode (no webservice spec or
 * credentials confirmed yet — brief §8): the back office records that a
 * submission happened through the authority's own portal and tracks its
 * protocol number here, rather than this platform calling a real API.
 */
export const govSubmissionRoutes = new Hono()
  .use("*", requireSession)
  .get("/", requirePermission("certificates.view"), zValidator("query", osIdQuery), async (c) =>
    c.json(await repo.listForOs(c.req.valid("query").ordemServicoId)),
  )
  .post("/", requirePermission("certificates.issue"), zValidator("json", NewGovSubmission), async (c) =>
    c.json(await repo.insert(c.req.valid("json")), 201),
  )
  .put(
    "/:id",
    requirePermission("certificates.issue"),
    zValidator("param", idParam),
    zValidator("json", UpdateGovSubmission),
    async (c) => {
      const updated = await repo.update(c.req.valid("param").id, c.req.valid("json"));
      if (!updated) throw new NotFoundError("Gov submission");
      return c.json(updated);
    },
  );
