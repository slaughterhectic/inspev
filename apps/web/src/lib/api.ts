import { hc } from "hono/client";
import type { AppType } from "@inspev/api/app";
import {
  AssignOrdemServico,
  Certificate,
  CertificateSummary,
  ChecklistResponse,
  ChecklistLibraryEntry,
  ChecklistResponseSummary,
  ChecklistTemplate,
  ChecklistTemplateSummary,
  ClaimOrdemServico,
  EnrollmentTicket,
  GovSubmission,
  Inspector,
  InspectorWithAccess,
  Instrument,
  IssueCertificate,
  LaudoView,
  NewChecklistResponse,
  NewChecklistTemplate,
  NewGovSubmission,
  NewInspector,
  NewInstrument,
  NewNonConformity,
  NewOrdemServico,
  NewRole,
  NewUser,
  NonConformity,
  NonConformitySummary,
  OrdemServico,
  OrdemServicoSummary,
  OsEvent,
  PhotoUploadResult,
  Role,
  SCHEMA_VERSION,
  SCHEMA_VERSION_HEADER,
  SESSION_HEADER,
  SessionInfo,
  type SignatureDrawing,
  type Prioridade,
  UpdateChecklistTemplate,
  UpdateGovSubmission,
  UpdateInspector,
  UpdateInstrument,
  UpdateNonConformity,
  UpdateOrdemServico,
  UpdateRole,
  UpdateUser,
  UpsertOrdemServicoLaudo,
  User,
  type LoginRequest,
} from "@inspev/schema";
import { AgendaConfig, Solicitacao, type UpdateSolicitacao } from "@inspev/schema";
import { z } from "zod";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3034";

const SESSION_KEY = "inspev_session_token";

export function getSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export function setSessionToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(SESSION_KEY, token);
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    // Private-window/storage-blocked: session just won't persist across reloads.
  }
}

/**
 * Typed RPC client sharing the server's `AppType` — method/path/body are checked
 * at compile time, no codegen. Every request announces the schema version it was
 * built against, and the session token (once logged in) as a bearer-style header.
 */
const client = hc<AppType>(API_URL, {
  headers: () => {
    const headers: Record<string, string> = { [SCHEMA_VERSION_HEADER]: SCHEMA_VERSION };
    const token = getSessionToken();
    if (token) headers[SESSION_HEADER] = token;
    return headers;
  },
});

/** An error carrying the HTTP status, so the UI can special-case 401/403/426/etc. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Minimal structural shape `unwrap`/`unwrapVoid` actually use — not the full
 * DOM `Response` type, which hono/client's `ClientResponse<T>` doesn't
 * structurally satisfy in every version (it adds/omits a couple of streaming
 * properties). Both a plain `fetch` `Response` and a hono client response
 * already satisfy this.
 */
type MinimalResponse = { ok: boolean; status: number; json(): Promise<unknown> };

// `z.ZodType<T>` with a single type argument defaults its Input generic to
// equal Output (`ZodType<T, ZodTypeDef, T>`) — but a schema with a `.default()`
// field (e.g. LaudoView's `laudo.horarios`) has a genuinely different, more
// permissive Input type (the field is optional pre-default). Binding only
// Output here (`any` for Def/Input) accepts any schema that *produces* T,
// regardless of what it accepts going in — which is all `unwrap` needs.
async function unwrap<T>(res: MinimalResponse, schema: z.ZodType<T, z.ZodTypeDef, any>): Promise<T> {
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

async function unwrapVoid(res: MinimalResponse): Promise<void> {
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(res.status, body?.message ?? `Erro ${res.status}`);
  }
}

// ---- Session / auth ----

const LoginResponse = SessionInfo.extend({ token: z.string() });

export async function login(input: LoginRequest) {
  const res = await client.session.login.$post({ json: input });
  return unwrap(res, LoginResponse);
}

export async function logout() {
  await client.session.logout.$post();
}

export async function getSession() {
  const res = await client.session.me.$get();
  return unwrap(res, SessionInfo);
}

// ---- Roles / Access control ----

export async function listRoles() {
  const res = await client.roles.$get();
  return unwrap(res, z.array(Role));
}
export async function createRole(input: NewRole) {
  const res = await client.roles.$post({ json: input });
  return unwrap(res, Role);
}
export async function updateRole(id: string, input: UpdateRole) {
  const res = await client.roles[":id"].$put({ param: { id }, json: input });
  return unwrap(res, Role);
}
export async function deleteRole(id: string) {
  const res = await client.roles[":id"].$delete({ param: { id } });
  await unwrapVoid(res);
}

// ---- Users ----

export async function listUsers() {
  const res = await client.users.$get();
  return unwrap(res, z.array(User));
}
export async function createUser(input: NewUser) {
  const res = await client.users.$post({ json: input });
  return unwrap(res, User);
}
export async function updateUser(id: string, input: UpdateUser) {
  const res = await client.users[":id"].$put({ param: { id }, json: input });
  return unwrap(res, User);
}
export async function deleteUser(id: string) {
  const res = await client.users[":id"].$delete({ param: { id } });
  await unwrapVoid(res);
}

// ---- Inspectors ----

export async function listInspectors() {
  const res = await client.inspectors.$get();
  return unwrap(res, z.array(InspectorWithAccess));
}
export async function getInspector(id: string) {
  const res = await client.inspectors[":id"].$get({ param: { id } });
  return unwrap(res, InspectorWithAccess);
}
export async function createInspector(input: NewInspector) {
  const res = await client.inspectors.$post({ json: input });
  return unwrap(res, Inspector);
}
export async function updateInspector(id: string, input: UpdateInspector) {
  const res = await client.inspectors[":id"].$put({ param: { id }, json: input });
  return unwrap(res, Inspector);
}
export async function deleteInspector(id: string) {
  const res = await client.inspectors[":id"].$delete({ param: { id } });
  await unwrapVoid(res);
}
export async function getInspectorSignature(id: string): Promise<SignatureDrawing | null> {
  const res = await client.inspectors[":id"].signature.$get({ param: { id } });
  const body = await unwrap(res, z.object({ signature: z.unknown() }));
  return (body.signature as SignatureDrawing | null) ?? null;
}
export async function setInspectorSignature(id: string, sig: SignatureDrawing) {
  const res = await client.inspectors[":id"].signature.$put({ param: { id }, json: sig });
  await unwrapVoid(res);
}
export async function deleteInspectorSignature(id: string) {
  const res = await client.inspectors[":id"].signature.$delete({ param: { id } });
  await unwrapVoid(res);
}
export async function signLaudoAsRt(osId: string, inspectorId: string): Promise<LaudoView> {
  const res = await client.laudos[":osId"].signature.rt[":inspectorId"].$post({ param: { osId, inspectorId } });
  return unwrap<LaudoView>(res, LaudoView);
}
export async function createEnrollment(id: string) {
  const res = await client.inspectors[":id"].enrollment.$post({ param: { id } });
  return unwrap(res, EnrollmentTicket);
}
export async function revokeAccess(id: string) {
  const res = await client.inspectors[":id"].revoke.$post({ param: { id } });
  await unwrapVoid(res);
}

// ---- Checklists ----

export async function listChecklists() {
  const res = await client.checklists.$get();
  return unwrap(res, z.array(ChecklistTemplateSummary));
}
export async function getChecklist(id: string) {
  const res = await client.checklists[":id"].$get({ param: { id } });
  return unwrap(res, ChecklistTemplate);
}
export async function createChecklist(input: NewChecklistTemplate) {
  const res = await client.checklists.$post({ json: input });
  return unwrap(res, ChecklistTemplate);
}
export async function updateChecklist(id: string, input: UpdateChecklistTemplate) {
  const res = await client.checklists[":id"].$put({ param: { id }, json: input });
  return unwrap(res, ChecklistTemplate);
}
/** Work orders not inspected yet that would receive an edit of this checklist. */
export async function getChecklistUsage(id: string) {
  const res = await client.checklists[":id"].usage.$get({ param: { id } });
  return unwrap(res, z.object({ ordens: z.array(z.object({ id: z.string(), numero: z.number() })) }));
}
export async function listChecklistLibrary() {
  const res = await client.checklists.library.$get();
  return unwrap(res, z.array(ChecklistLibraryEntry));
}
export async function importLibraryTemplate(key: string) {
  const res = await client.checklists.library[":key"].import.$post({ param: { key } });
  return unwrap(res, ChecklistTemplate);
}
export async function importAllLibraryTemplates() {
  const res = await client.checklists.library["import-all"].$post();
  return unwrap(res, z.object({ created: z.number() }));
}
export function fetchChecklistPdfBlobUrl(id: string) {
  return fetchAuthedBlobUrl(`/checklists/${id}/pdf`);
}
export async function duplicateChecklist(id: string) {
  const res = await client.checklists[":id"].duplicate.$post({ param: { id } });
  return unwrap(res, ChecklistTemplate);
}
export async function deleteChecklist(id: string) {
  const res = await client.checklists[":id"].$delete({ param: { id } });
  await unwrapVoid(res);
}

// ---- Ordens de serviço ----

export async function listOrdens() {
  const res = await client["ordens-servico"].$get();
  return unwrap(res, z.array(OrdemServicoSummary));
}
export async function getOrdem(id: string) {
  const res = await client["ordens-servico"][":id"].$get({ param: { id } });
  return unwrap(res, OrdemServicoSummary);
}
export async function createOrdem(input: NewOrdemServico) {
  const res = await client["ordens-servico"].$post({ json: input });
  return unwrap(res, OrdemServico);
}
export async function updateOrdem(id: string, input: UpdateOrdemServico) {
  const res = await client["ordens-servico"][":id"].$put({ param: { id }, json: input });
  return unwrap(res, OrdemServico);
}
export async function atribuirOrdem(id: string, input: AssignOrdemServico) {
  const res = await client["ordens-servico"][":id"].atribuir.$post({ param: { id }, json: input });
  return unwrap(res, OrdemServico);
}
export async function deleteOrdem(id: string) {
  const res = await client["ordens-servico"][":id"].$delete({ param: { id } });
  await unwrapVoid(res);
}
export async function listOsEvents(id: string) {
  const res = await client["ordens-servico"][":id"].events.$get({ param: { id } });
  return unwrap(res, z.array(OsEvent));
}
export async function unassignOrdem(id: string) {
  const res = await client["ordens-servico"][":id"].unassign.$post({ param: { id } });
  return unwrap(res, OrdemServico);
}
export async function rescheduleOrdem(id: string, input: { agendadaPara: Date | null; inspetorId?: string }) {
  const res = await client["ordens-servico"][":id"].reschedule.$post({ param: { id }, json: input });
  return unwrap(res, OrdemServico);
}
export async function setPrioridadeOrdem(id: string, prioridade: Prioridade) {
  const res = await client["ordens-servico"][":id"].prioridade.$put({ param: { id }, json: { prioridade } });
  return unwrap(res, OrdemServico);
}
/** Saves one inspector's arranged queue, first to last. */
export async function arrangeFila(inspetorId: string, ordemIds: string[]) {
  const res = await client["ordens-servico"].fila.$put({ json: { inspetorId, ordemIds } });
  return unwrap(res, z.array(OrdemServicoSummary));
}
/** Inspector-mode (web): my assigned queue. */
export async function listAssignedOrdens() {
  const res = await client["ordens-servico"].assigned.$get();
  return unwrap(res, z.array(OrdemServicoSummary));
}
/** Inspector-mode (web): claim an OS via its work-order QR. */
export async function claimOrdem(id: string, input?: ClaimOrdemServico) {
  const res = await client["ordens-servico"][":id"].claim.$post({ param: { id }, json: input ?? {} });
  return unwrap(res, OrdemServico);
}

// ---- Responses ----

export async function listResponses(opts?: { templateId?: string; limit?: number }) {
  const res = await client.responses.$get({ query: opts as Record<string, string> ?? {} });
  return unwrap(res, z.array(ChecklistResponseSummary));
}
export async function getResponse(id: string) {
  const res = await client.responses[":id"].$get({ param: { id } });
  return unwrap(res, ChecklistResponse);
}
/**
 * Fetches a protected binary endpoint (a PDF or photo) with the same auth
 * headers the typed client sends, and returns an object URL. Needed because
 * these are opened via plain navigation / `<a href>` / `<img src>` in the
 * UI — none of which can carry the custom session/device header, so a bare
 * URL to these endpoints always came back "Missing session" in production
 * (reachable here, but not visible from a dev box pointed at localhost).
 * Caller owns the returned URL; revoke it (`URL.revokeObjectURL`) once done,
 * though for a one-off open/download the tab holding it is usually enough.
 */
async function fetchAuthedBlobUrl(path: string): Promise<string> {
  const headers: Record<string, string> = { [SCHEMA_VERSION_HEADER]: SCHEMA_VERSION };
  const token = getSessionToken();
  if (token) headers[SESSION_HEADER] = token;
  const res = await fetch(`${API_URL}${path}`, { headers });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new ApiError(res.status, body?.message ?? `Erro ${res.status}`);
  }
  return URL.createObjectURL(await res.blob());
}

export function fetchPhotoBlobUrl(responseId: string, questionId: string, file: string) {
  return fetchAuthedBlobUrl(`/responses/${responseId}/photos/${questionId}/${file}`);
}

// ---- Laudos ----

export async function getLaudo(osId: string): Promise<LaudoView> {
  const res = await client.laudos[":osId"].$get({ param: { osId } });
  // Explicit type argument: the `horarios` field (a zod `.record().default({})`)
  // re-inferred through `unwrap`'s own generic produces a structurally-equal
  // but nominally distinct type in this TS/zod version (only this field is
  // affected — everything else round-trips fine); binding T directly to the
  // exported `LaudoView` type sidesteps the re-inference instead of fighting it.
  return unwrap<LaudoView>(res, LaudoView);
}
export async function saveLaudo(osId: string, input: UpsertOrdemServicoLaudo): Promise<LaudoView> {
  const res = await client.laudos[":osId"].$put({ param: { osId }, json: input });
  return unwrap<LaudoView>(res, LaudoView);
}
export async function signLaudo(osId: string, drawing: SignatureDrawing): Promise<LaudoView> {
  const res = await client.laudos[":osId"].signature.$put({ param: { osId }, json: drawing });
  return unwrap<LaudoView>(res, LaudoView);
}
export async function clearLaudoSignature(osId: string): Promise<LaudoView> {
  const res = await client.laudos[":osId"].signature.$delete({ param: { osId } });
  return unwrap<LaudoView>(res, LaudoView);
}
export function fetchLaudoPdfBlobUrl(osId: string) {
  return fetchAuthedBlobUrl(`/laudos/${osId}/pdf`);
}

// ---- Certificates ----

export async function listCertificates() {
  const res = await client.certificates.$get();
  return unwrap(res, z.array(CertificateSummary));
}
export async function issueCertificate(input: IssueCertificate) {
  const res = await client.certificates.$post({ json: input });
  return unwrap(res, Certificate);
}
export async function cancelCertificate(id: string) {
  const res = await client.certificates[":id"].cancel.$post({ param: { id } });
  return unwrap(res, Certificate);
}
export function fetchCertificatePdfBlobUrl(id: string) {
  return fetchAuthedBlobUrl(`/certificates/${id}/pdf`);
}

// ---- Non-conformities ----

export async function listNonConformities() {
  const res = await client.nonconformities.$get();
  return unwrap(res, z.array(NonConformitySummary));
}
export async function createNonConformity(input: NewNonConformity) {
  const res = await client.nonconformities.$post({ json: input });
  return unwrap(res, NonConformity);
}
export async function updateNonConformity(id: string, input: UpdateNonConformity) {
  const res = await client.nonconformities[":id"].$put({ param: { id }, json: input });
  return unwrap(res, NonConformity);
}

// ---- Instruments ----

export async function listInstruments() {
  const res = await client.instruments.$get();
  return unwrap(res, z.array(Instrument));
}
export async function createInstrument(input: NewInstrument) {
  const res = await client.instruments.$post({ json: input });
  return unwrap(res, Instrument);
}
export async function updateInstrument(id: string, input: UpdateInstrument) {
  const res = await client.instruments[":id"].$put({ param: { id }, json: input });
  return unwrap(res, Instrument);
}
export async function deleteInstrument(id: string) {
  const res = await client.instruments[":id"].$delete({ param: { id } });
  await unwrapVoid(res);
}

// ---- Gov submissions ----

export async function listGovSubmissions(ordemServicoId: string) {
  const res = await client["gov-submissions"].$get({ query: { ordemServicoId } });
  return unwrap(res, z.array(GovSubmission));
}
export async function createGovSubmission(input: NewGovSubmission) {
  const res = await client["gov-submissions"].$post({ json: input });
  return unwrap(res, GovSubmission);
}
export async function updateGovSubmission(id: string, input: UpdateGovSubmission) {
  const res = await client["gov-submissions"][":id"].$put({ param: { id }, json: input });
  return unwrap(res, GovSubmission);
}

// ---- Inspector-mode fill flow (web) ----

export async function submitResponse(input: NewChecklistResponse) {
  const res = await client.responses.$post({ json: input });
  return unwrap(res, ChecklistResponse);
}

/**
 * Uploads one answer photo. `slotIndex` is the question's `photoSlots` array
 * index (a plain digit), not the slot's text label — the label travels only in
 * the `NewAnswer.photos[].slot` of the submit payload. No typed hono/client
 * helper exists for a raw binary PUT, so this builds the request directly,
 * reusing the same session/device-token header lookup as the typed client.
 */
export async function uploadAnswerPhoto(
  responseId: string,
  questionId: string,
  slotIndex: number,
  file: File,
): Promise<PhotoUploadResult> {
  const headers: Record<string, string> = { [SCHEMA_VERSION_HEADER]: SCHEMA_VERSION, "content-type": file.type };
  const token = getSessionToken();
  if (token) headers[SESSION_HEADER] = token;
  const res = await fetch(`${API_URL}/responses/${responseId}/photos/${questionId}/${slotIndex}`, {
    method: "PUT",
    headers,
    body: file,
  });
  return unwrap(res, PhotoUploadResult);
}

// ---- Online booking requests (from the public website) ----

export async function listSolicitacoes() {
  const res = await client.solicitacoes.$get();
  return unwrap(res, z.array(Solicitacao));
}
export async function countSolicitacoesNovas() {
  const res = await client.solicitacoes.contagem.$get();
  return unwrap(res, z.object({ novas: z.number() }));
}
export async function getSolicitacao(id: string) {
  const res = await client.solicitacoes[":id"].$get({ param: { id } });
  return unwrap(res, Solicitacao);
}
export async function getSolicitacaoPorOs(osId: string) {
  const res = await client.solicitacoes["por-os"][":id"].$get({ param: { id: osId } });
  return unwrap(res, Solicitacao.nullable());
}
export async function updateSolicitacao(id: string, input: UpdateSolicitacao) {
  const res = await client.solicitacoes[":id"].$put({ param: { id }, json: input });
  return unwrap(res, Solicitacao);
}
export async function recusarSolicitacao(id: string, motivo: string) {
  const res = await client.solicitacoes[":id"].recusar.$post({ param: { id }, json: { motivo } });
  return unwrap(res, Solicitacao);
}
export async function converterSolicitacao(id: string) {
  const res = await client.solicitacoes[":id"].converter.$post({ param: { id } });
  return unwrap(res, OrdemServico);
}
export function fetchSolicitacaoDocumentoUrl(id: string, docId: string) {
  return fetchAuthedBlobUrl(`/solicitacoes/${id}/documentos/${docId}`);
}
export async function getAgendaConfig() {
  const res = await client.solicitacoes["agenda-config"].$get();
  return unwrap(res, AgendaConfig);
}
export async function saveAgendaConfig(config: AgendaConfig) {
  const res = await client.solicitacoes["agenda-config"].$put({ json: config });
  return unwrap(res, AgendaConfig);
}
