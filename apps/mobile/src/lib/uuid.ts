/**
 * RFC-4122 v4 UUID. Used as the client-generated response id so a retried sync
 * is idempotent on the server — uniqueness is all that matters here, not
 * cryptographic strength, so Math.random is fine.
 */
export function uuidv4(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
