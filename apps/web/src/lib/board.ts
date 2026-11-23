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
