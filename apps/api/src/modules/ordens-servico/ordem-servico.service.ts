import { ValidationError, NotFoundError } from "../../platform/http";
import type {
  AssignOrdemServico,
  NewOrdemServico,
  OrdemServico,
  OrdemServicoSummary,
  UpdateOrdemServico,
} from "@inspec/schema";
import * as repo from "./ordem-servico.repo";

// Statuses that mean the OS is (or has been) in an inspector's hands — reaching
// any of them requires the assignment fields to be filled in.
const ASSIGNED_STATUSES = new Set(["atribuida", "em_inspecao", "reprovada", "aprovada", "emitida", "entregue"]);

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

/** The OSes assigned to one inspector — what their device pulls to work on. */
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
  try {
    return await repo.insertOrdem(input);
  } catch (e) {
    rethrowFk(e);
  }
}

export async function updateOrdem(id: string, input: UpdateOrdemServico): Promise<OrdemServico> {
  assertAssignable(input);
  let updated: OrdemServico | null;
  try {
    updated = await repo.updateOrdem(id, input);
  } catch (e) {
    rethrowFk(e);
  }
  if (!updated) throw new NotFoundError("Ordem de serviço");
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

export async function deleteOrdem(id: string): Promise<void> {
  const deleted = await repo.deleteOrdem(id);
  if (!deleted) throw new NotFoundError("Ordem de serviço");
}
