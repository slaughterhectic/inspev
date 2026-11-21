import { NotFoundError, ValidationError } from "../../platform/http";
import { db } from "../../platform/db";
import { findInspectorSignatureOnFile } from "../inspectors/inspector.repo";
import {
  type ChecklistResponse,
  type ChecklistTemplate,
  type LaudoMeasurement,
  type LaudoView,
  type UpsertOrdemServicoLaudo,
  type SignLaudo,
  type Signature,
} from "@inspev/schema";
import { getOrdem } from "../ordens-servico";
import { findInspectorSignature, findResponse, findTemplateSnapshot } from "../responses";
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
    signatures: {
      inspector: await resolveInspectorSignature(response, ordemServico.inspetorId, ordemServico.inspetorNome),
      rt: await repo.findRtSignature(osId),
    },
  };
}

/**
 * The inspector's line: the signature drawn on the device with this response,
 * else the inspector's signature on file (registered by the admin).
 */
async function resolveInspectorSignature(
  response: ChecklistResponse | null,
  inspetorId: string | null,
  inspetorNome: string | null,
): Promise<Signature | null> {
  if (!response) return null;
  const captured = await findInspectorSignature(response.id);
  if (captured) return captured;
  const inspectorId = response.inspectorId ?? inspetorId;
  if (!inspectorId) return null;
  const onFile = await findInspectorSignatureOnFile(inspectorId);
  if (!onFile) return null;
  const [ins] = await db()`select name from inspectors where id = ${inspectorId}`;
  return {
    ...onFile,
    signerName: ins?.name ?? inspetorNome ?? "",
    signerRole: "Inspetor",
    signedAt: response.completedAt ?? response.startedAt,
  };
}

/**
 * Signs the laudo as Responsável Técnico with the RT's signature on file. The
 * chosen inspector must be flagged RT and have a signature registered.
 */
export async function signLaudoAsRt(osId: string, rtInspectorId: string): Promise<LaudoView> {
  if (!(await repo.osExists(osId))) throw new NotFoundError("Ordem de serviço");
  const [rt] = await db()`select name, is_responsavel_tecnico as "isRt" from inspectors where id = ${rtInspectorId}`;
  if (!rt) throw new NotFoundError("Inspector");
  if (!rt.isRt) throw new ValidationError("Este inspetor não é Responsável Técnico.");
  const onFile = await findInspectorSignatureOnFile(rtInspectorId);
  if (!onFile) throw new ValidationError("Este Responsável Técnico não tem assinatura cadastrada.");
  if (!(await repo.findLaudoByOs(osId))) await repo.upsertLaudoByOs(osId, {});
  await repo.setRtSignature(osId, { ...onFile, signerName: rt.name, signerRole: "Responsável Técnico", signedAt: new Date() });
  return getLaudo(osId);
}

/** The technical lead signs the laudo; identity comes from the session, never the body. */
export async function signLaudo(osId: string, drawing: SignLaudo, signerName: string): Promise<LaudoView> {
  if (!(await repo.osExists(osId))) throw new NotFoundError("Ordem de serviço");
  if (!(await repo.findLaudoByOs(osId))) await repo.upsertLaudoByOs(osId, {});
  await repo.setRtSignature(osId, { ...drawing, signerName, signerRole: "Responsável Técnico", signedAt: new Date() });
  return getLaudo(osId);
}

export async function clearLaudoSignature(osId: string): Promise<LaudoView> {
  await repo.setRtSignature(osId, null);
  return getLaudo(osId);
}

export async function saveLaudo(osId: string, input: UpsertOrdemServicoLaudo): Promise<LaudoView> {
  if (!(await repo.osExists(osId))) throw new NotFoundError("Ordem de serviço");
  await repo.upsertLaudoByOs(osId, input);
  return getLaudo(osId);
}
