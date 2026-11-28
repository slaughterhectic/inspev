import { ConflictError, NotFoundError, ValidationError } from "../../platform/http";
import {
  MAX_PHOTO_BYTES,
  extensionForContentType,
  readPhoto,
  type StoredObject,
  savePhoto,
} from "../../platform/storage";
import type { ChecklistResponse, NewChecklistResponse, PhotoUploadResult } from "@inspev/schema";
import * as repo from "./response.repo";
import { patchLaudoByOs } from "../laudo/laudo.repo";

function pgCode(e: unknown): string | undefined {
  const err = e as { errno?: string; code?: string };
  return err?.errno ?? err?.code;
}

export async function ingestResponse(
  input: NewChecklistResponse,
  inspectorId: string,
): Promise<{ response: ChecklistResponse; created: boolean }> {
  if (!(await repo.templateExists(input.templateId))) {
    console.warn(`[responses] ingest rejected: unknown templateId ${input.templateId} (response ${input.id})`);
    throw new ValidationError("Template desconhecido — sincronize os checklists antes de enviar.");
  }
  // An inspection can only be pushed against an OS handed to this inspector, and
  // an OS takes exactly one inspection. Each refusal carries a `code` the phone
  // uses to stop retrying and show the right action (not a generic error loop).
  const gate = await repo.submissionGate(input.ordemServicoId, inspectorId, input.id);
  if (gate !== "ok") {
    console.warn(`[responses] ingest rejected (${gate}): OS ${input.ordemServicoId}, inspector ${inspectorId}, response ${input.id}`);
    switch (gate) {
      case "not_found":
        throw new ConflictError("Esta ordem de serviço não existe mais.", "os_not_found");
      case "reassigned":
        throw new ConflictError("Esta OS foi transferida para outro inspetor.", "os_reassigned");
      case "already_inspected":
        throw new ConflictError("Esta OS já possui uma inspeção enviada.", "os_already_inspected");
      case "closed":
        throw new ConflictError("Esta OS não está mais aberta para inspeção (cancelada ou concluída).", "os_closed");
    }
  }
  try {
    const result = await repo.insertResponse(input, inspectorId);
    // Ambient readings and stage times taken on site go onto the laudo, filling
    // only what the office hasn't already set.
    if (result.created && (input.ambiente || input.horarios)) {
      await patchLaudoByOs(
        input.ordemServicoId,
        {
          ambienteTemperatura: input.ambiente?.temperatura ?? undefined,
          ambienteUmidade: input.ambiente?.umidade ?? undefined,
          horarios: input.horarios,
        },
        { onlyEmpty: true },
      );
    }
    return result;
  } catch (e) {
    const code = pgCode(e);
    if (code === "23503" || code === "23514") {
      const { detail, constraint } = e as { detail?: string; constraint?: string };
      console.warn(`[responses] ingest rejected (pg ${code}) ${constraint ?? ""} ${detail ?? ""}`.trim());
    }
    // A foreign-key violation on answers.question_id means the client answered
    // questions that no longer exist — editing a checklist replaces its whole
    // question set with new ids, orphaning answers queued offline against the old one.
    if (code === "23503") {
      throw new ValidationError(
        "Esta inspeção responde a perguntas que não existem mais (o checklist foi editado depois que ela foi preenchida).",
      );
    }
    if (code === "23514") {
      throw new ValidationError("Valor de resposta inválido para uma das perguntas.");
    }
    throw e;
  }
}

export async function getResponse(id: string): Promise<ChecklistResponse> {
  const response = await repo.findResponse(id);
  if (!response) throw new NotFoundError("Response");
  return response;
}

export function listResponses(opts: { templateId?: string; limit?: number }) {
  return repo.listResponses({ templateId: opts.templateId, limit: Math.min(opts.limit ?? 100, 500) });
}

export async function storePhoto(
  responseId: string,
  questionId: string,
  slot: string,
  contentType: string | undefined,
  data: ArrayBuffer,
): Promise<PhotoUploadResult> {
  const ext = extensionForContentType(contentType);
  if (!ext) throw new ValidationError("Unsupported image type; use JPEG, PNG, or WebP.");
  if (data.byteLength === 0) throw new ValidationError("Empty photo body.");
  if (data.byteLength > MAX_PHOTO_BYTES) throw new ValidationError("Photo exceeds the 10 MB limit.");

  const photoPath = `${responseId}/${questionId}/${slot}.${ext}`;
  await savePhoto(photoPath, data, `image/${ext === "jpg" ? "jpeg" : ext}`);
  return { photoPath };
}

export async function getPhoto(objectPath: string): Promise<StoredObject> {
  const photo = await readPhoto(objectPath);
  if (!photo) throw new NotFoundError("Photo");
  return photo;
}
