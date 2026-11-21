import type { OsEvent, OsEventAction, OsEventActorType } from "@inspev/schema";
import { db } from "./db";
import { parseJsonColumnDeep } from "./json-column";
import type { SessionUser } from "./session";

/**
 * Append-only audit trail per service order (`os_events`). The actor is
 * resolved from the request — a web session user or a paired device's
 * inspector — never from client input. Recording never fails the action that
 * triggered it (a missed audit row is logged, not thrown).
 */
export type Actor = { type: OsEventActorType; id: string | null; name: string };

export const SYSTEM_ACTOR: Actor = { type: "sistema", id: null, name: "Sistema" };

type ActorContext = { get(key: "user"): SessionUser | undefined; get(key: "inspectorId"): string | undefined };

export async function actorFrom(c: ActorContext): Promise<Actor> {
  const user = c.get("user");
  if (user) return { type: "usuario", id: user.id, name: user.name };
  const inspectorId = c.get("inspectorId");
  if (inspectorId) {
    const [row] = await db()`select name from inspectors where id = ${inspectorId}`;
    return { type: "inspetor", id: inspectorId, name: row?.name ?? "Inspetor" };
  }
  return SYSTEM_ACTOR;
}

export async function recordOsEvent(
  osId: string,
  action: OsEventAction,
  actor: Actor,
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db()`
      insert into os_events (ordem_servico_id, action, actor_type, actor_id, actor_name, details)
      values (${osId}, ${action}, ${actor.type}, ${actor.id}, ${actor.name}, ${JSON.stringify(details)}::jsonb)`;
  } catch (e) {
    console.error(`[audit] failed to record ${action} for OS ${osId}:`, e);
  }
}

export async function listOsEvents(osId: string): Promise<OsEvent[]> {
  const rows = await db()`
    select id, ordem_servico_id as "ordemServicoId", at, action, actor_type as "actorType",
           actor_name as "actorName", details
    from os_events where ordem_servico_id = ${osId}
    order by at asc, id asc`;
  return rows.map((r: OsEvent & { details: unknown }) => ({
    ...r,
    details: parseJsonColumnDeep<Record<string, unknown>>(r.details, {}),
  }));
}

/** Inspector display name, for event details. */
export async function inspectorName(id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const [row] = await db()`select name from inspectors where id = ${id}`;
  return row?.name ?? null;
}
