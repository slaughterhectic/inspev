/**
 * Single source of truth for the data-model version.
 *
 * Bump MAJOR when you make a breaking change to any domain schema (a field is
 * removed/renamed/retyped, an enum value is removed, a required field is added).
 * Bump MINOR for backward-compatible additions (a new optional field, a new
 * endpoint). Clients and server compare the MAJOR component to decide whether
 * they can talk to each other — see `isSchemaCompatible`.
 */
export const SCHEMA_VERSION = "1.3" as const;

export function schemaMajor(version: string): number {
  return Number(version.split(".")[0]);
}

/** A client is compatible with the server when they share the same MAJOR. */
export function isSchemaCompatible(clientVersion: string, serverVersion = SCHEMA_VERSION): boolean {
  return schemaMajor(clientVersion) === schemaMajor(serverVersion);
}

/** Header used by every client to announce the schema version it was built against. */
export const SCHEMA_VERSION_HEADER = "x-inspev-schema-version";
