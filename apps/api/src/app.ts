import { Hono } from "hono";
import { logger } from "hono/logger";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { SCHEMA_VERSION, SCHEMA_VERSION_HEADER } from "@inspec/schema";
import { schemaVersionGuard } from "./platform/schema-version";
import { isOriginAllowed } from "./platform/config";
import { checklistRoutes } from "./modules/checklists";
import { inspectorRoutes } from "./modules/inspectors";
import { ordemServicoRoutes } from "./modules/ordens-servico";
import { authRoutes } from "./modules/auth";
import { responseRoutes } from "./modules/responses";
import { laudoRoutes } from "./modules/laudo";

/**
 * Composition root of the modular monolith. Each feature module exposes a Hono
 * router that is mounted here under its own path prefix; adding a module is a
 * one-line `.route()` call. The exported `AppType` is what the web/mobile RPC
 * client imports for end-to-end type safety — no codegen.
 */
const app = new Hono()
  .use("*", logger())
  .use(
    "*",
    cors({
      origin: (origin) => isOriginAllowed(origin) ?? undefined,
      allowHeaders: ["Content-Type", "Authorization", SCHEMA_VERSION_HEADER],
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    }),
  )
  .use("*", schemaVersionGuard)
  .get("/health", (c) => c.json({ status: "ok", schemaVersion: SCHEMA_VERSION }))
  .route("/checklists", checklistRoutes)
  .route("/inspectors", inspectorRoutes)
  .route("/ordens-servico", ordemServicoRoutes)
  .route("/auth", authRoutes)
  .route("/responses", responseRoutes)
  .route("/laudos", laudoRoutes);

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ message: err.message }, err.status);
  console.error(err);
  return c.json({ message: "Internal Server Error" }, 500);
});

export type AppType = typeof app;
export { app };
