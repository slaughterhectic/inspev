import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { SCHEMA_VERSION, SCHEMA_VERSION_HEADER, isSchemaCompatible } from "@inspec/schema";

/**
 * Guards against the model-drift problem: every client announces the schema
 * version it was built against via the `x-inspec-schema-version` header. If the
 * MAJOR differs from the server's, we reject the request with 426 instead of
 * letting a mismatched payload silently corrupt data. Requests without the
 * header (e.g. a browser hitting /health) pass through.
 */
export const schemaVersionGuard = createMiddleware(async (c, next) => {
  const clientVersion = c.req.header(SCHEMA_VERSION_HEADER);
  if (clientVersion && !isSchemaCompatible(clientVersion)) {
    throw new HTTPException(426, {
      message: `Incompatible schema version: client ${clientVersion}, server ${SCHEMA_VERSION}. Please update.`,
    });
  }
  c.header("x-inspec-server-schema-version", SCHEMA_VERSION);
  await next();
});
