import type { OrdemServicoSummary } from "@inspev/schema";

/** Row id for the "sem inspetor" lane of the agenda. */
export const UNASSIGNED = "none";
export const DEFAULT_HOUR = 9;

export type MovePlan =
  | { kind: "noop" }
  | { kind: "error"; reason: "cantUnassign" | "needsChecklist" }
  | { kind: "move"; agendadaPara: Date; inspetorId?: string };

/**
 * What dropping `os` on agenda cell `overId` ("<inspectorId|none>|YYYY-MM-DD")
 * means: same time of day on the new date (09:00 if it had none), and a
 * reassignment when the row changes. Pure, so it's unit-tested.
 */
export function planMove(
  os: Pick<OrdemServicoSummary, "agendadaPara" | "inspetorId" | "checklistTemplateId">,
  overId: string,
): MovePlan {
  const [rowId, key] = overId.split("|");
  if (!rowId || !key) return { kind: "noop" };
  const [y, m, d] = key.split("-").map(Number);
  const prev = os.agendadaPara ? new Date(os.agendadaPara) : null;
  const target = new Date(y!, m! - 1, d!, prev?.getHours() ?? DEFAULT_HOUR, prev?.getMinutes() ?? 0);
  const toInspector = rowId === UNASSIGNED ? null : rowId;

  if (toInspector === null && os.inspetorId) return { kind: "error", reason: "cantUnassign" };
  const reassign = !!toInspector && toInspector !== os.inspetorId;
  if (reassign && !os.checklistTemplateId) return { kind: "error", reason: "needsChecklist" };
  if (!reassign && prev && prev.getTime() === target.getTime()) return { kind: "noop" };
  return { kind: "move", agendadaPara: target, ...(reassign ? { inspetorId: toInspector! } : {}) };
}
