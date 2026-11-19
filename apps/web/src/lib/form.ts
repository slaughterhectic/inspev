import { useCallback, useState } from "react";
import type { z } from "zod";

/**
 * Reusable, schema-driven field-error handling for forms. Validation lives in the
 * shared Zod schemas (the source of truth), and this surfaces each issue at the
 * field it belongs to instead of a single form-level message.
 *
 *   const { errors, validate, clear, setFieldError } = useFieldErrors();
 *   const data = validate(NewInspector, { name, cpf, email });
 *   if (!data) return;            // `errors` is now populated, keyed by field
 *   <Input aria-invalid={!!errors.name} onChange={() => clear("name")} />
 *   <FieldError>{errors.name}</FieldError>
 *
 * Errors are keyed by the issue's dot-joined path, so nested/array fields work
 * too (e.g. `questions.0.text`).
 */
export type FieldErrors = Record<string, string>;

export function toFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!(key in out)) out[key] = issue.message; // first issue per field wins
  }
  return out;
}

export function useFieldErrors() {
  const [errors, setErrors] = useState<FieldErrors>({});

  /**
   * Validates `value` against `schema`; on failure populates `errors` and returns
   * null. Returns the schema's *output* type, so transforms/defaults (e.g. a Zod
   * `.default()`) are reflected in the parsed result.
   */
  const validate = useCallback(
    <S extends z.ZodTypeAny>(schema: S, value: unknown): z.output<S> | null => {
      const result = schema.safeParse(value);
      if (result.success) {
        setErrors({});
        return result.data;
      }
      setErrors(toFieldErrors(result.error));
      return null;
    },
    [],
  );

  /** Clears one field's error — call from onChange so it fades as the user fixes it. */
  const clear = useCallback((field: string) => {
    setErrors((e) => {
      if (!(field in e)) return e;
      const { [field]: _removed, ...rest } = e;
      return rest;
    });
  }, []);

  /** Pins an error to a field — e.g. mapping a server 409 onto the offending input. */
  const setFieldError = useCallback((field: string, message: string) => {
    setErrors((e) => ({ ...e, [field]: message }));
  }, []);

  return { errors, validate, clear, setFieldError, reset: () => setErrors({}) };
}
