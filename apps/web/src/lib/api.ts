import { hc } from "hono/client";
import type { AppType } from "@inspec/api/app";
import {
  ChecklistResponse,
  ChecklistResponseSummary,
  ChecklistTemplate,
  ChecklistTemplateSummary,
  EnrollmentTicket,
  Inspector,
  InspectorWithAccess,
  OrdemServico,
  OrdemServicoSummary,
  SCHEMA_VERSION,
  SCHEMA_VERSION_HEADER,
  type AssignOrdemServico,
  type NewChecklistTemplate,
  type NewInspector,
  type NewOrdemServico,
  type UpdateChecklistTemplate,
  type UpdateInspector,
  type UpdateOrdemServico,
} from "@inspec/schema";
import { z } from "zod";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3033";

/**
 * Typed RPC client sharing the server's `AppType` — method/path/body are checked
 * at compile time, no codegen. Every request announces the schema version it was
 * built against so the server's guard can reject incompatible clients.
 */
const client = hc<AppType>(API_URL, {
  headers: { [SCHEMA_VERSION_HEADER]: SCHEMA_VERSION },
});

/** An error carrying the HTTP status, so the UI can special-case 426/404/etc. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function unwrap<T>(res: Response, schema: z.ZodType<T>): Promise<T> {
  if (!res.ok) {
    if (res.status === 426) {
      throw new ApiError(426, "Esta versão do app está desatualizada. Recarregue a página.");
    }
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(res.status, body?.message ?? `Erro ${res.status}`);
  }
  // Responses are re-validated against the shared schemas (timestamps become
  // real Dates) — the same source-of-truth discipline the server uses.
  return schema.parse(await res.json());
}

export async function listChecklists() {
  return unwrap(await client.checklists.$get(), z.array(ChecklistTemplateSummary));
}

export async function getChecklist(id: string) {
  return unwrap(await client.checklists[":id"].$get({ param: { id } }), ChecklistTemplate);
}

export async function listResponses(limit = 500) {
  return unwrap(
    await client.responses.$get({ query: { limit: String(limit) } }),
    z.array(ChecklistResponseSummary),
  );
}

export async function getResponse(id: string) {
  return unwrap(await client.responses[":id"].$get({ param: { id } }), ChecklistResponse);
}

/** Public URL for an answer's photo (served through the API's photo endpoint). */
export function photoUrl(responseId: string, photoPath: string): string {
  const file = photoPath.split("/").pop() ?? photoPath;
  return `${API_URL}/responses/${responseId}/photos/${file}`;
}

export async function createChecklist(input: NewChecklistTemplate) {
  return unwrap(await client.checklists.$post({ json: input }), ChecklistTemplate);
}

export async function updateChecklist(id: string, input: UpdateChecklistTemplate) {
  return unwrap(await client.checklists[":id"].$put({ param: { id }, json: input }), ChecklistTemplate);
}

export async function deleteChecklist(id: string) {
  const res = await client.checklists[":id"].$delete({ param: { id } });
  if (!res.ok) throw new ApiError(res.status, `Erro ${res.status}`);
}

export async function listInspectors() {
  return unwrap(await client.inspectors.$get(), z.array(InspectorWithAccess));
}

export async function getInspector(id: string) {
  return unwrap(await client.inspectors[":id"].$get({ param: { id } }), InspectorWithAccess);
}

/** Admin: generate a pairing QR ticket for an inspector. */
export async function createEnrollment(id: string) {
  return unwrap(
    await client.inspectors[":id"].enrollment.$post({ param: { id } }),
    EnrollmentTicket,
  );
}

/** Admin: revoke a device's access immediately. */
export async function revokeAccess(id: string) {
  const res = await client.inspectors[":id"].revoke.$post({ param: { id } });
  if (!res.ok) throw new ApiError(res.status, `Erro ${res.status}`);
}

export async function createInspector(input: NewInspector) {
  return unwrap(await client.inspectors.$post({ json: input }), Inspector);
}

export async function updateInspector(id: string, input: UpdateInspector) {
  return unwrap(await client.inspectors[":id"].$put({ param: { id }, json: input }), Inspector);
}

export async function deleteInspector(id: string) {
  const res = await client.inspectors[":id"].$delete({ param: { id } });
  if (!res.ok) throw new ApiError(res.status, `Erro ${res.status}`);
}

export async function listOrdens() {
  return unwrap(await client["ordens-servico"].$get(), z.array(OrdemServicoSummary));
}

export async function getOrdem(id: string) {
  return unwrap(await client["ordens-servico"][":id"].$get({ param: { id } }), OrdemServicoSummary);
}

export async function createOrdem(input: NewOrdemServico) {
  return unwrap(await client["ordens-servico"].$post({ json: input }), OrdemServico);
}

export async function updateOrdem(id: string, input: UpdateOrdemServico) {
  return unwrap(
    await client["ordens-servico"][":id"].$put({ param: { id }, json: input }),
    OrdemServico,
  );
}

export async function deleteOrdem(id: string) {
  const res = await client["ordens-servico"][":id"].$delete({ param: { id } });
  if (!res.ok) throw new ApiError(res.status, `Erro ${res.status}`);
}

/** Assign an OS to an inspector + checklist in one step (moves it to `atribuida`). */
export async function assignOrdem(id: string, input: AssignOrdemServico) {
  return unwrap(
    await client["ordens-servico"][":id"].atribuir.$post({ param: { id }, json: input }),
    OrdemServico,
  );
}
