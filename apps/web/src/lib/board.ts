import type { OrdemServicoSummary } from "@inspev/schema";

/** Lane id of the unassigned queue on the distribution board. */
export const QUEUE = "queue";

export type AssignPlan =
  | { kind: "noop" }
  | { kind: "error"; reason: "draft" | "started" | "finished" }
  | { kind: "assign"; inspetorId: string; needsChecklist: boolean; started?: boolean }
  | { kind: "unassign" };

/**
 * What dropping `os` on a board lane means. Lanes are the queue or an
 * inspector id. Pure, so it's unit-tested.
 */
export function planAssign(
  os: Pick<OrdemServicoSummary, "status" | "inspetorId" | "checklistTemplateId">,
  lane: string,
): AssignPlan {
  const current = os.inspetorId ?? QUEUE;
  if (lane === current) return { kind: "noop" };
  // Being inspected on a phone: it can still go to another inspector (with a
  // strong warning), but not back to the queue.
  if (os.status === "em_inspecao") {
    if (lane === QUEUE) return { kind: "error", reason: "started" };
    return { kind: "assign", inspetorId: lane, needsChecklist: !os.checklistTemplateId, started: true };
  }
  if (os.status === "rascunho") return { kind: "error", reason: "draft" };
  if (os.status !== "aberta" && os.status !== "atribuida") return { kind: "error", reason: "finished" };
  if (lane === QUEUE) return { kind: "unassign" };
  return { kind: "assign", inspetorId: lane, needsChecklist: !os.checklistTemplateId };
}

/**
 * Reordering inside one inspector's lane: `ids` is the lane top to bottom.
 * Dropping onto a card takes that card's place — moving down lands after
 * it, moving up lands before it. Returns null when nothing changes.
 */
export function planReorder(ids: string[], activeId: string, overId: string): string[] | null {
  const from = ids.indexOf(activeId);
  const to = ids.indexOf(overId);
  if (from < 0 || to < 0 || from === to) return null;
  const next = ids.filter((id) => id !== activeId);
  next.splice(to, 0, activeId);
  return next;
}
