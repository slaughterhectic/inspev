import { ValidationError, NotFoundError, ConflictError } from "../../platform/http";
import type {
  RescheduleOrdem,
  AssignOrdemServico,
  ClaimOrdemServico,
  NewOrdemServico,
  OrdemServico,
  OrdemServicoSummary,
  Prioridade,
  UpdateOrdemServico,
} from "@inspev/schema";
import { PRIORIDADE_LABELS } from "@inspev/schema";
import * as repo from "./ordem-servico.repo";
import { inspectorName, recordOsEvent, type Actor } from "../../platform/audit";
import { osLabel, pushToInspector } from "../../platform/push";
import { patchLaudoByOs } from "../laudo/laudo.repo";

/** Copies the CRLV data typed on the OS form onto the OS's laudo (only fields sent). */
async function saveVehicleRegistration(osId: string, input: { veiculoRegistro?: Record<string, unknown> }) {
  const reg = input.veiculoRegistro;
  if (!reg || !Object.values(reg).some((v) => v !== undefined)) return;
  await patchLaudoByOs(osId, reg);
}

// Statuses that mean the OS is (or has been) in an inspector's hands — reaching
// any of them requires the assignment fields to be filled in.
const ASSIGNED_STATUSES = new Set(["atribuida", "em_inspecao", "reprovada", "aprovada", "emitida", "entregue"]);

// Statuses where an inspection is still open to be filled out. Once a response
// is submitted the OS moves to "aprovada"/"reprovada" and leaves this set —
// re-claiming or re-submitting against it past that point must be rejected,
// not treated as a harmless repeat of an already-done action.
const OPEN_FOR_INSPECTION_STATUSES = new Set(["atribuida", "em_inspecao"]);

/**
 * Business logic for service orders. Inputs are already validated by the route's
 * zod-validator, so this layer covers existence checks and turns a foreign-key
 * violation (an unknown inspector/checklist) into a friendly 400.
 */

function pgCode(e: unknown): string | undefined {
  const err = e as { errno?: string; code?: string };
  return err?.errno ?? err?.code;
}

function rethrowFk(e: unknown): never {
  // 23503 = foreign_key_violation: inspetorId or checklistTemplateId doesn't exist.
  if (pgCode(e) === "23503") {
    throw new ValidationError("Inspetor ou checklist informado não existe.");
  }
  throw e;
}

export function listOrdens(): Promise<OrdemServicoSummary[]> {
  return repo.listOrdens();
}

/** The OSes assigned to one inspector — what their device/queue pulls to work on. */
export function listAssigned(inspectorId: string): Promise<OrdemServicoSummary[]> {
  return repo.listAssignedTo(inspectorId);
}

/** An OS can only enter an inspector's hands once it names an inspector + checklist. */
function assertAssignable(input: UpdateOrdemServico): void {
  if (input.status && ASSIGNED_STATUSES.has(input.status) && (!input.inspetorId || !input.checklistTemplateId)) {
    throw new ValidationError("Atribua um inspetor e um checklist antes de avançar a OS.");
  }
}

export async function getOrdem(id: string): Promise<OrdemServicoSummary> {
  const ordem = await repo.findOrdem(id);
  if (!ordem) throw new NotFoundError("Ordem de serviço");
  return ordem;
}

export async function createOrdem(input: NewOrdemServico): Promise<OrdemServico> {
  // Picking an inspector + checklist at creation time is the same commitment
  // `atribuirOrdem` makes later — without this, an OS created with both already
  // filled in would sit at "aberta" and never show up in that inspector's
  // queue (`listAssignedTo` only pulls "atribuida"/"em_inspecao").
  // Cast: the schema narrows creation-time status to "rascunho" | "aberta" so a
  // client can't request any other state directly — "atribuida" here comes
  // only from this trusted server-side bump, never from `input` itself.
  const status = (
    input.status === "aberta" && input.inspetorId && input.checklistTemplateId ? "atribuida" : input.status
  ) as NewOrdemServico["status"];
  let created: OrdemServico;
  try {
    created = await repo.insertOrdem({ ...input, status });
  } catch (e) {
    rethrowFk(e);
  }
  await saveVehicleRegistration(created.id, input);
  return created;
}

export async function updateOrdem(id: string, input: UpdateOrdemServico): Promise<OrdemServico> {
  assertAssignable(input);
  const before = await repo.findOrdem(id);
  let updated: OrdemServico | null;
  try {
    updated = await repo.updateOrdem(id, input);
  } catch (e) {
    rethrowFk(e);
  }
  if (!updated) throw new NotFoundError("Ordem de serviço");
  await saveVehicleRegistration(id, input);
  // Handing an order that was being inspected to someone else: the new
  // inspector hasn't started it.
  if (before?.status === "em_inspecao" && before.inspetorId !== updated.inspetorId) {
    await repo.resetStartedStatus(id);
  }
  return (await repo.reconcileAssignmentStatus(id)) ?? updated;
}

/**
 * The phone opened the order to inspect it. Moves `atribuida` → `em_inspecao`
 * so the office sees it's underway (and gets a stronger warning before moving
 * it). Idempotent: already started, or no longer this inspector's, is a no-op
 * that returns the order as it is — the phone sends this from a queue, maybe
 * late, and must never fail on it.
 */
export async function startInspection(id: string, inspetorId: string): Promise<{ ordem: OrdemServico; started: boolean }> {
  const ordem = await repo.findOrdem(id);
  if (!ordem) throw new NotFoundError("Ordem de serviço");
  const started = await repo.markInspectionStarted(id, inspetorId);
  return { ordem: (started ?? ordem) as OrdemServico, started: !!started };
}

/** Takes an assigned (not yet started) order off its inspector, back to the queue. */
export async function unassignOrdem(id: string): Promise<OrdemServico> {
  const ordem = await repo.findOrdem(id);
  if (!ordem) throw new NotFoundError("Ordem de serviço");
  if (ordem.status !== "atribuida") {
    throw new ValidationError(
      ordem.status === "em_inspecao"
        ? "A inspeção já começou — não é possível retirar do inspetor."
        : "Só ordens atribuídas podem voltar para a fila.",
    );
  }
  const updated = await repo.unassignOrdem(id);
  if (!updated) throw new ConflictError("A ordem mudou de estado — atualize a tela.");
  return updated;
}

/**
 * Assign an OS to an inspector in one step. A rascunho (documentação pendente)
 * can't be assigned — complete it first; cancelled/finished OSes are off-limits
 * too. A vehicle is guaranteed by the create/update schema, but we guard anyway.
 */
export async function atribuirOrdem(id: string, input: AssignOrdemServico): Promise<OrdemServico> {
  const ordem = await repo.findOrdem(id);
  if (!ordem) throw new NotFoundError("Ordem de serviço");
  if (ordem.status === "rascunho") {
    throw new ValidationError("Complete a documentação da OS (está em rascunho) antes de atribuir.");
  }
  if (ordem.status === "cancelada" || ordem.status === "entregue") {
    throw new ValidationError("Esta OS não pode mais ser atribuída.");
  }
  if (!ordem.veiculoPlaca && !ordem.veiculoChassi) {
    throw new ValidationError("Informe a placa ou o chassi do veículo antes de atribuir.");
  }
  let assigned: OrdemServico | null;
  try {
    assigned = await repo.assignOrdem(id, input.inspetorId, input.checklistTemplateId);
  } catch (e) {
    rethrowFk(e);
  }
  if (!assigned) throw new NotFoundError("Ordem de serviço");
  return assigned;
}

/**
 * The work-order-QR fast path (plan's "Path A"): an inspector scans the OS's
 * QR. If it's open with a checklist already chosen and nobody assigned yet,
 * this claims it to the scanning inspector in one step. Already claimed by
 * that same inspector is treated as a no-op success (re-scanning is harmless);
 * claimed by someone else is a 409.
 */
export async function claimOrdem(id: string, input: ClaimOrdemServico): Promise<OrdemServico> {
  const ordem = await repo.findOrdem(id);
  if (!ordem) throw new NotFoundError("Ordem de serviço");
  if (ordem.inspetorId === input.inspetorId) {
    // Re-scanning the same OS's QR is only a harmless no-op while it's still
    // open to be filled out — once it's moved past that (inspection already
    // submitted), the QR must not reopen it for a second, duplicate response.
    if (OPEN_FOR_INSPECTION_STATUSES.has(ordem.status)) return ordem as OrdemServico;
    throw new ValidationError("Esta ordem de serviço já foi concluída e não pode ser reaberta.");
  }
  if (ordem.inspetorId) {
    throw new ConflictError("Esta ordem de serviço já foi assumida por outro inspetor.");
  }
  if (ordem.status === "rascunho" || ordem.status === "cancelada" || ordem.status === "entregue") {
    throw new ValidationError("Esta ordem de serviço não está disponível para ser assumida.");
  }
  if (!ordem.checklistTemplateId) {
    throw new ValidationError("Esta ordem de serviço ainda não tem um checklist definido.");
  }
  const claimed = await repo.claimOrdem(id, input.inspetorId);
  if (!claimed) throw new ConflictError("Esta ordem de serviço já foi assumida por outro inspetor.");
  return claimed;
}

export async function deleteOrdem(id: string): Promise<void> {
  let deleted: boolean;
  try {
    deleted = await repo.deleteOrdem(id);
  } catch (e) {
    // An inspection, certificate, non-conformity… still points at it: those are
    // real records, so the OS stays — say so instead of a bare 500.
    if ((e as { errno?: string; code?: string })?.errno === "23503" || (e as { code?: string })?.code === "23503") {
      throw new ConflictError(
        "Esta OS tem inspeção, certificado ou outros registros vinculados e não pode ser excluída. Cancele-a em vez de excluir.",
        "os_com_vinculos",
      );
    }
    throw e;
  }
  if (!deleted) throw new NotFoundError("Ordem de serviço");
}

// ---- Audit trail + push (called by the routes, which know the actor) ----

type OsSnapshot = Pick<
  OrdemServico,
  "id" | "numero" | "status" | "inspetorId" | "agendadaPara" | "veiculoPlaca" | "veiculoChassi" | "clienteNome"
> & { prioridade?: Prioridade };

const fmtWhen = (d: Date | null) =>
  d ? new Date(d).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : null;

/**
 * Records what changed between two states of an OS and pushes the inspector
 * concerned. `before` null = just created. Field edits other than schedule /
 * inspector collapse into one "editada" event.
 */
export async function auditOsChange(before: OsSnapshot | null, after: OsSnapshot, actor: Actor, opts: { edited?: boolean } = {}) {
  const label = osLabel(after);
  if (!before) {
    await recordOsEvent(after.id, "criada", actor, { status: after.status });
  } else if (opts.edited) {
    await recordOsEvent(after.id, "editada", actor);
  }

  if (before && before.prioridade && after.prioridade && before.prioridade !== after.prioridade) {
    await recordOsEvent(after.id, "prioridade_alterada", actor, {
      de: PRIORIDADE_LABELS[before.prioridade],
      para: PRIORIDADE_LABELS[after.prioridade],
    });
    if (after.prioridade === "urgente" && after.inspetorId && (after.status === "atribuida" || after.status === "em_inspecao")) {
      pushToInspector(after.inspetorId, {
        title: "OS marcada como urgente",
        body: label,
        data: { ordemServicoId: after.id, kind: "priority" },
      });
    }
  }

  const beforeWhen = before?.agendadaPara ? new Date(before.agendadaPara).getTime() : null;
  const afterWhen = after.agendadaPara ? new Date(after.agendadaPara).getTime() : null;
  if (beforeWhen !== afterWhen && afterWhen != null) {
    await recordOsEvent(after.id, beforeWhen == null ? "agendada" : "reagendada", actor, {
      de: fmtWhen(before?.agendadaPara ?? null),
      para: fmtWhen(after.agendadaPara),
    });
    if (before && before.inspetorId === after.inspetorId && after.inspetorId) {
      pushToInspector(after.inspetorId, {
        title: "Inspeção reagendada",
        body: `${label} · ${fmtWhen(after.agendadaPara)}`,
        data: { ordemServicoId: after.id, kind: "rescheduled" },
      });
    }
  }

  if (before?.inspetorId && !after.inspetorId) {
    await recordOsEvent(after.id, "desatribuida", actor, { de: await inspectorName(before.inspetorId) });
    pushToInspector(before.inspetorId, {
      title: "OS retirada da sua fila",
      body: label,
      data: { ordemServicoId: after.id, kind: "unassigned" },
    });
  }

  if ((before?.inspetorId ?? null) !== (after.inspetorId ?? null) && after.inspetorId) {
    await recordOsEvent(after.id, before?.inspetorId ? "reatribuida" : "atribuida", actor, {
      de: await inspectorName(before?.inspetorId),
      para: await inspectorName(after.inspetorId),
    });
    // The previous inspector loses it from their phone queue — tell them.
    if (before?.inspetorId) {
      pushToInspector(before.inspetorId, {
        title: "OS transferida para outro inspetor",
        body: label,
        data: { ordemServicoId: after.id, kind: "reassigned_away" },
      });
    }
    if (after.status === "atribuida" || after.status === "em_inspecao") {
      pushToInspector(after.inspetorId, {
        title: "Nova ordem de serviço",
        body: after.agendadaPara ? `${label} · ${fmtWhen(after.agendadaPara)}` : label,
        data: { ordemServicoId: after.id, kind: "assigned" },
      });
    }
  }
}

/**
 * Calendar drag-and-drop: move to a new time and, optionally, to another
 * inspector (a full reassignment, keeping the OS's checklist).
 */
export async function rescheduleOrdem(id: string, input: RescheduleOrdem): Promise<OrdemServico> {
  const ordem = await repo.findOrdem(id);
  if (!ordem) throw new NotFoundError("Ordem de serviço");
  if (!OPEN_FOR_INSPECTION_STATUSES.has(ordem.status) && ordem.status !== "aberta" && ordem.status !== "rascunho") {
    throw new ValidationError("Só é possível reagendar ordens ainda não inspecionadas.");
  }
  if (input.inspetorId && input.inspetorId !== ordem.inspetorId) {
    if (!ordem.checklistTemplateId) throw new ValidationError("Defina o checklist da OS antes de atribuir um inspetor.");
    await atribuirOrdem(id, { inspetorId: input.inspetorId, checklistTemplateId: ordem.checklistTemplateId });
  }
  const updated = await repo.setSchedule(id, input.agendadaPara);
  if (!updated) throw new NotFoundError("Ordem de serviço");
  return updated;
}

/** Board: change an order's priority. */
export async function setPrioridade(id: string, prioridade: Prioridade): Promise<OrdemServico> {
  const updated = await repo.setPrioridade(id, prioridade);
  if (!updated) throw new NotFoundError("Ordem de serviço");
  return updated;
}

/**
 * Board: store an inspector's arranged queue. Every id must be in that
 * inspector's active queue (atribuída / em inspeção), each once. Records a
 * timeline event on the orders whose place changed and tells the inspector.
 */
export async function arrangeFila(inspetorId: string, ordemIds: string[], actor: Actor): Promise<OrdemServicoSummary[]> {
  if (new Set(ordemIds).size !== ordemIds.length) throw new ValidationError("A fila tem ordens repetidas.");
  const active = new Set(await repo.activeQueueIds(inspetorId));
  if (ordemIds.some((id) => !active.has(id))) {
    throw new ConflictError("A fila deste inspetor mudou — atualize a tela.");
  }
  const before = new Map((await repo.listAssignedTo(inspetorId)).map((o, i) => [o.id, i + 1]));
  await repo.arrangeFila(inspetorId, ordemIds);
  const after = await repo.listAssignedTo(inspetorId);
  let moved = 0;
  for (const [i, o] of after.entries()) {
    const was = before.get(o.id);
    if (was !== i + 1) {
      moved++;
      await recordOsEvent(o.id, "fila_reordenada", actor, { de: was ? `${was}º` : "—", para: `${i + 1}º` });
    }
  }
  if (moved > 0 && after[0]) {
    pushToInspector(inspetorId, {
      title: "Sua fila foi reorganizada",
      body: `Próxima: ${osLabel(after[0])}`,
      data: { ordemServicoId: after[0].id, kind: "queue" },
    });
  }
  return after;
}
