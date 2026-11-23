import { HTTPException } from "hono/http-exception";
import type { ZodError } from "zod";

/**
 * Domain-level errors a module can throw from its service layer; the global
 * error handler in app.ts maps them to HTTP responses, keeping modules free of
 * HTTP concerns.
 */
export class NotFoundError extends HTTPException {
  constructor(resource: string) {
    super(404, { message: `${resource} not found` });
  }
}

export class ConflictError extends HTTPException {
  /** Machine-readable reason, sent as `code` so clients can react (not just display). */
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(409, { message });
    this.code = code;
  }
}

export class ValidationError extends HTTPException {
  constructor(message: string) {
    super(400, { message });
  }
}

export class ForbiddenError extends HTTPException {
  constructor(message = "Forbidden") {
    super(403, { message });
  }
}

/**
 * `zValidator` hook that turns a schema failure into our standard `{ message }`
 * 400 (instead of zod's raw `{ success, error }` shape, which clients can't read)
 * and logs the offending field, so a rejected request is legible in the API log.
 * Pass as the third arg: `zValidator("json", Schema, zHook)`.
 */
export function zHook(result: { success: boolean; error?: ZodError }, _c: unknown) {
  if (result.success) return;
  const detail = result.error!.issues
    .map((i) => `${i.path.join(".") || "(body)"}: ${i.message}`)
    .join("; ");
  console.warn(`[validation] ${detail}`);
  throw new ValidationError(detail);
}
