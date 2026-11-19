/**
 * Bun's SQL client returns `jsonb` columns as the raw text, not a parsed
 * value (confirmed empirically — there's no flag to opt into auto-parsing as
 * of this Bun version). Every repo that selects a jsonb column must run its
 * value through this before handing it to callers/Zod, or it round-trips as a
 * double-encoded JSON *string* instead of the array/object it actually is.
 */
export function parseJsonColumn<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}
