import { Hono } from "hono";
import { logger } from "hono/logger";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { SCHEMA_VERSION, SCHEMA_VERSION_HEADER, SESSION_HEADER } from "@inspev/schema";
import { schemaVersionGuard } from "./platform/schema-version";
import { corsOrigins, isOriginAllowed } from "./platform/config";
import { checklistRoutes } from "./modules/checklists";
import { inspectorRoutes } from "./modules/inspectors";
import { ordemServicoRoutes } from "./modules/ordens-servico";
import { authRoutes } from "./modules/auth";
import { responseRoutes } from "./modules/responses";
import { laudoRoutes } from "./modules/laudo";
import { certificateRoutes } from "./modules/certificates";
import { nonconformityRoutes } from "./modules/nonconformities";
import { instrumentRoutes } from "./modules/instruments";
import { govSubmissionRoutes } from "./modules/gov-submissions";
import { roleRoutes } from "./modules/roles";
import { userRoutes, sessionRoutes } from "./modules/users";
import { eventRoutes } from "./modules/events.routes";
import { publicAgendaRoutes, solicitacaoRoutes } from "./modules/solicitacoes";
import { publishChange } from "./platform/events";
import { ConflictError } from "./platform/http";

/**
 * Composition root of the modular monolith. Each feature module exposes a Hono
 * router that is mounted here under its own path prefix; adding a module is a
 * one-line `.route()` call. The exported `AppType` is what web/mobile import
 * for an end-to-end typed RPC client (`hono/client`, no codegen).
 */
const app = new Hono()
  // The SSE stream carries the session token in its query string — keep it out of access logs.
  .use("*", (c, next) => (c.req.path.startsWith("/events") ? next() : logger()(c, next)))
  .use(
    "*",
    cors({
      origin: (origin) => isOriginAllowed(origin) ?? undefined,
      allowHeaders: ["Content-Type", "Authorization", "x-upload-token", SCHEMA_VERSION_HEADER, SESSION_HEADER],
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      credentials: true,
    }),
  )
  .use("*", schemaVersionGuard)
  // Every successful write feeds the live change stream (see platform/events).
  .use("*", async (c, next) => {
    await next();
    const method = c.req.method;
    if (method === "GET" || method === "OPTIONS" || c.res.status >= 400) return;
    const first = new URL(c.req.url).pathname.split("/").filter(Boolean)[0] ?? "";
    // Bookings made on the public website surface in the back-office inbox.
    const resource = first === "public" ? "solicitacoes" : first;
    if (resource && resource !== "session") publishChange({ resource, method, at: new Date().toISOString() });
  })
  .get("/health", (c) => c.json({ status: "ok", schemaVersion: SCHEMA_VERSION }))
  .route("/checklists", checklistRoutes)
  .route("/inspectors", inspectorRoutes)
  .route("/ordens-servico", ordemServicoRoutes)
  .route("/auth", authRoutes)
  .route("/responses", responseRoutes)
  .route("/laudos", laudoRoutes)
  .route("/certificates", certificateRoutes)
  .route("/nonconformities", nonconformityRoutes)
  .route("/instruments", instrumentRoutes)
  .route("/gov-submissions", govSubmissionRoutes)
  .route("/roles", roleRoutes)
  .route("/users", userRoutes)
  .route("/session", sessionRoutes)
  .route("/solicitacoes", solicitacaoRoutes)
  .route("/public", publicAgendaRoutes)
  .route("/events", eventRoutes);

app.onError((err, c) => {
  if (err instanceof ConflictError && err.code) return c.json({ message: err.message, code: err.code }, 409);
  if (err instanceof HTTPException) return c.json({ message: err.message }, err.status);
  console.error(err);
  return c.json({ message: "Internal Server Error" }, 500);
});

export type AppType = typeof app;
export { app };
