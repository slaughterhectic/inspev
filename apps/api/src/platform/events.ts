/**
 * In-process change feed behind the `/events` SSE stream. Every successful
 * write publishes `{ resource }` (the first path segment: "ordens-servico",
 * "responses", …) so open dashboards refetch the instant an inspector submits
 * or an OS changes status — instead of polling. Single-process by design (one
 * Bun API instance); a multi-instance deploy would swap this for Postgres
 * LISTEN/NOTIFY behind the same two functions.
 */
export type ChangeEvent = { resource: string; method: string; at: string };

type Listener = (e: ChangeEvent) => void;
const listeners = new Set<Listener>();

export function publishChange(e: ChangeEvent): void {
  for (const l of listeners) {
    try {
      l(e);
    } catch {
      // A broken subscriber must never fail the write that triggered it.
    }
  }
}

export function subscribeChanges(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
