import { NotFoundError } from "../../platform/http";
import {
  type ChecklistResponse,
  type ChecklistTemplate,
  type LaudoMeasurement,
  type LaudoView,
  type UpsertOrdemServicoLaudo,
} from "@inspev/schema";
import { getOrdem } from "../ordens-servico";
import { findResponse, findTemplateSnapshot } from "../responses";
import { listCertificatesForOs } from "../certificates";
import { getTemplate } from "../checklists/checklist.service";
import * as repo from "./laudo.repo";

/**
 * Assembles the renderer-agnostic laudo for an OS: the stored blocos A/C, the
 * linked inspection response (the full A/R/NA/texto_livre grid) and the
 * measured numbers recovered straight from the template's numeric questions —
 * generalized across every form, not scoped to one (contrast with `hallas`,
 * which hardcoded a measurement catalog file per form).
 */

/**
 * The template to render a response against: its own snapshot (taken at
 * submission — see `response.repo.insertResponse`) when one exists, so a
 * later edit to the live template can't corrupt this response's laudo/PDF.
 * Falls back to the live template only for responses inserted before
 * snapshotting existed.
 */
export async function resolveTemplateForResponse(response: ChecklistResponse): Promise<ChecklistTemplate> {
  const snapshot = await findTemplateSnapshot(response.id);
  return snapshot ?? (await getTemplate(response.templateId));
}

async function resolveMeasurements(response: ChecklistResponse | null): Promise<LaudoMeasurement[]> {
  if (!response) return [];
  const answerByQuestion = new Map(response.answers.map((a) => [a.questionId, a]));
  const template = await resolveTemplateForResponse(response);
  const specs = repo.numericQuestionSpecsFromTemplate(template);
  return specs.map((spec) => {
    const answer = answerByQuestion.get(spec.questionId);
    return {
      ...spec,
      value: answer?.numberValue ?? null,
      verdict: answer?.value ?? null,
      note: answer?.note ?? null,
    };
  });
}

export async function getLaudo(osId: string): Promise<LaudoView> {
  const ordemServico = await getOrdem(osId); // throws NotFoundError if the OS is gone
  // Lazily create the laudo row so the web always has one to edit.
  const stored = (await repo.findLaudoByOs(osId)) ?? (await repo.upsertLaudoByOs(osId, {}));
  // Owner/document/chassis were already typed on the OS — show them prefilled
  // (saving the form persists them) instead of asking for them twice.
  const laudo = {
    ...stored,
    proprietarioNome: stored.proprietarioNome ?? ordemServico.clienteNome,
    proprietarioDocumento: stored.proprietarioDocumento ?? ordemServico.clienteDocumento,
    chassi: stored.chassi ?? ordemServico.veiculoChassi,
  };

  const responseId = await repo.findResponseIdForOs(osId);
  const response = responseId ? await findResponse(responseId) : null;

  return {
    ordemServico,
    laudo,
    response,
    measurements: await resolveMeasurements(response),
    certificates: await listCertificatesForOs(osId),
  };
}

export async function saveLaudo(osId: string, input: UpsertOrdemServicoLaudo): Promise<LaudoView> {
  if (!(await repo.osExists(osId))) throw new NotFoundError("Ordem de serviço");
  await repo.upsertLaudoByOs(osId, input);
  return getLaudo(osId);
}
