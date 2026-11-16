import { NotFoundError } from "../../platform/http";
import {
  FORM_TEC_002_1_MEASUREMENTS,
  type ChecklistResponse,
  type LaudoMeasurement,
  type LaudoView,
  type UpsertOrdemServicoLaudo,
} from "@inspec/schema";
import { getOrdem } from "../ordens-servico/ordem-servico.service";
import { findResponse } from "../responses/response.repo";
import * as repo from "./laudo.repo";

/**
 * Assembles the renderer-agnostic laudo for an OS: the stored blocos A/C/D, the
 * linked inspection response (A/R/NA grid) and the measured numbers recovered by
 * the questions' `code` against the form's measurement catalog. Scoped to
 * FORM-TEC-002.1 for now (the only form with a code catalog).
 */

/** Resolve a template's measurements from a response, keyed by catalog code. */
async function resolveMeasurements(
  response: ChecklistResponse | null,
): Promise<LaudoMeasurement[]> {
  const answerByQuestion = new Map((response?.answers ?? []).map((a) => [a.questionId, a]));
  const questionByCode = new Map<string, string>();
  if (response) {
    for (const q of await repo.findQuestionCodes(response.templateId)) {
      questionByCode.set(q.code, q.id);
    }
  }
  return FORM_TEC_002_1_MEASUREMENTS.map((spec) => {
    const questionId = questionByCode.get(spec.code) ?? null;
    const answer = questionId ? answerByQuestion.get(questionId) : undefined;
    return {
      code: spec.code,
      label: spec.label,
      unit: spec.unit,
      decimals: spec.decimals,
      min: spec.min,
      max: spec.max,
      value: answer?.numberValue ?? null,
      verdict: answer?.value ?? null,
      questionId,
      note: answer?.note ?? null,
    };
  });
}

export async function getLaudo(osId: string): Promise<LaudoView> {
  const ordemServico = await getOrdem(osId); // throws NotFoundError if the OS is gone
  // Lazily create the laudo row so the web always has one to edit.
  const laudo = (await repo.findLaudoByOs(osId)) ?? (await repo.upsertLaudoByOs(osId, {}));

  const responseId = await repo.findResponseIdForOs(osId);
  const response = responseId ? await findResponse(responseId) : null;

  return { ordemServico, laudo, response, measurements: await resolveMeasurements(response) };
}

export async function saveLaudo(osId: string, input: UpsertOrdemServicoLaudo): Promise<LaudoView> {
  await getOrdem(osId); // 404 if the OS doesn't exist
  await repo.upsertLaudoByOs(osId, input);
  return getLaudo(osId);
}

export async function linkResponse(osId: string, responseId: string): Promise<LaudoView> {
  await getOrdem(osId);
  const linked = await repo.linkResponseToOs(responseId, osId);
  if (!linked) throw new NotFoundError("Response");
  return getLaudo(osId);
}
