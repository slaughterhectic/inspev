import { z } from "zod";
import * as FileSystem from "expo-file-system/legacy";
import {
  ChecklistResponse,
  ChecklistTemplate,
  ChecklistTemplateSummary,
  DeviceSession,
  DeviceSessionInfo,
  type EnrollmentQr,
  NewChecklistResponse,
  OrdemServico,
  OrdemServicoSummary,
  PhotoUploadResult,
  SCHEMA_VERSION,
  SCHEMA_VERSION_HEADER,
} from "@inspev/schema";
import { getSession } from "./session";

const baseHeaders = { [SCHEMA_VERSION_HEADER]: SCHEMA_VERSION };

/** Why the device token was rejected — the server sends this in the 401 body. */
export type AuthFailure = "invalid" | "expired" | "revoked";

/** Thrown on a 401 so the sync layer can drop the session and lock the app. */
export class UnauthorizedError extends Error {
  readonly reason: AuthFailure;
  constructor(reason: AuthFailure = "invalid", message = "Acesso indisponível") {
    super(message);
    this.name = "UnauthorizedError";
    this.reason = reason;
  }
}

/**
 * The server answered with an error. `status` + `code` let the sync layer tell
 * a permanent refusal (stop retrying, ask the inspector) from a temporary one.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** The request never got an answer (no signal, DNS, timeout) — always worth retrying. */
export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NetworkError";
  }
}

/** JSON calls give up after this long — a weak signal must never freeze a screen. */
const REQUEST_TIMEOUT_MS = 20_000;
/** A photo upload is abandoned if it makes no progress for this long. */
const UPLOAD_STALL_MS = 45_000;

/** Turn a 401 response into an `UnauthorizedError`, keeping the server's reason. */
async function unauthorized(res: Response): Promise<UnauthorizedError> {
  const body = await res.text().catch(() => "");
  try {
    const { reason, message } = JSON.parse(body) as { reason?: string; message?: string };
    const known: AuthFailure =
      reason === "revoked" || reason === "expired" ? reason : "invalid";
    return new UnauthorizedError(known, message);
  } catch {
    return new UnauthorizedError();
  }
}

/** API base + bearer token from the current pairing session, or throw 401. */
function authContext(): { url: string; token: string } {
  const session = getSession();
  if (!session) throw new UnauthorizedError("invalid", "Dispositivo não pareado");
  return { url: session.apiUrl, token: session.token };
}

async function request<S extends z.ZodTypeAny>(path: string, schema: S, init?: RequestInit): Promise<z.output<S>> {
  return (await requestWithStatus(path, schema, init)).data;
}

async function requestWithStatus<S extends z.ZodTypeAny>(
  path: string,
  schema: S,
  init?: RequestInit,
): Promise<{ status: number; data: z.output<S> }> {
  const { url, token } = authContext();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${url}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { ...baseHeaders, Authorization: `Bearer ${token}`, ...init?.headers },
    });
  } catch {
    // fetch rejects before any response (no signal, DNS, refused, TLS, our
    // timeout) — the request never reached the API.
    throw new NetworkError("Sem conexão com o servidor.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401) throw await unauthorized(res);
  // Schema MAJOR mismatch: the server rejects a client built against another
  // model version. Nothing the operator can do but update the app.
  if (res.status === 426) {
    throw new ApiError(426, "Versão incompatível com o servidor — atualize o aplicativo.");
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let message = body;
    let code: string | undefined;
    try {
      const parsed = JSON.parse(body) as { message?: string; code?: string };
      message = parsed.message ?? body;
      code = parsed.code;
    } catch {
      // body wasn't JSON; keep the raw text
    }
    throw new ApiError(res.status, message || res.statusText || `Erro ${res.status}`, code);
  }
  return { status: res.status, data: schema.parse(await res.json()) };
}

/**
 * Pairing: redeem the QR's single-use code for a device token. Unauthenticated
 * by design (it's the bootstrap) and aimed at the API base the QR carries, since
 * the app has no session yet.
 */
export async function enroll(qr: EnrollmentQr): Promise<DeviceSession> {
  let res: Response;
  try {
    res = await fetch(`${qr.url}/auth/enroll`, {
      method: "POST",
      headers: { ...baseHeaders, "content-type": "application/json" },
      body: JSON.stringify({ code: qr.code }),
    });
  } catch {
    // The QR told us to call `qr.url`; surface it so a wrong/localhost address is
    // obvious (the device must be able to reach it — set the server PUBLIC_API_URL).
    throw new Error(`Não consegui acessar ${qr.url} a partir do celular. Confira o PUBLIC_API_URL do servidor (não use localhost).`);
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let message = body;
    try {
      message = (JSON.parse(body) as { message?: string }).message ?? body;
    } catch {
      // keep raw text
    }
    throw new Error(message || `Falha no pareamento (${res.status})`);
  }
  return DeviceSession.parse(await res.json());
}

/**
 * Cheapest authenticated call: confirms the device token is still valid (and
 * slides its idle window). Reads like `/checklists` stay open to a device
 * token too, so this is what lets a sync detect a revoked/expired token even
 * with an empty queue.
 */
export const verifySession = () => request("/auth/me", DeviceSessionInfo);

export const fetchTemplates = () => request("/checklists", z.array(ChecklistTemplateSummary));

export const fetchTemplate = (id: string) => request(`/checklists/${id}`, ChecklistTemplate);

/** The OSes assigned to this device's inspector — the fillable worklist. */
export const fetchAssignedOrdens = () =>
  request("/ordens-servico/assigned", z.array(OrdemServicoSummary));

/**
 * The work-order-QR fast path: claim an OS that's open with a checklist chosen
 * but not yet assigned to anyone. The acting inspector is resolved server-side
 * from the device token, so the body can be empty.
 */
export const claimOrdem = (ordemServicoId: string) =>
  request(`/ordens-servico/${ordemServicoId}/claim`, OrdemServico, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  });

/** The inspector opened the order on the phone: the office sees "em inspeção". Idempotent. */
export const startOrdem = (ordemServicoId: string) =>
  request(`/ordens-servico/${ordemServicoId}/start`, OrdemServico, { method: "POST" });

/** `created: false` = the server already had this inspection (an idempotent retry). */
export async function submitResponse(input: NewChecklistResponse): Promise<{ created: boolean }> {
  const { status } = await requestWithStatus("/responses", ChecklistResponse, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  return { created: status === 201 };
}

/**
 * Uploads a captured photo's raw bytes via PUT. `slotIndex` is the question's
 * `photoSlots` array index (not the label) — the URL's path segment. expo-
 * file-system streams the file straight from disk, so the image never has to
 * be base64-loaded into JS.
 */
export async function uploadPhoto(
  responseId: string,
  questionId: string,
  slotIndex: number,
  uri: string,
  mimeType: string,
): Promise<string> {
  const { url, token } = authContext();
  const task = FileSystem.createUploadTask(
    `${url}/responses/${responseId}/photos/${questionId}/${slotIndex}`,
    uri,
    {
      httpMethod: "PUT",
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { ...baseHeaders, Authorization: `Bearer ${token}`, "content-type": mimeType },
    },
    () => arm(), // any progress resets the stall timer
  );
  // Abandon an upload that stops making progress (signal dropped mid-photo)
  // instead of hanging the queue; it is retried later from scratch.
  let stalled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      stalled = true;
      void task.cancelAsync().catch(() => {});
    }, UPLOAD_STALL_MS);
  };
  arm();
  let res: Awaited<ReturnType<typeof task.uploadAsync>>;
  try {
    res = await task.uploadAsync();
  } catch {
    throw new NetworkError("Sem conexão ao enviar a foto.");
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!res || stalled) throw new NetworkError("O envio da foto parou (conexão instável).");
  if (res.status === 401) {
    // FileSystem upload gives us the body as a plain string.
    throw await unauthorized(new Response(res.body, { status: 401 }));
  }
  if (res.status >= 500) throw new NetworkError(`Servidor indisponível (${res.status}).`);
  if (res.status >= 400) {
    throw new ApiError(res.status, `Falha ao enviar foto (${res.status})`);
  }
  return PhotoUploadResult.parse(JSON.parse(res.body)).photoPath;
}

/** Registers the device's Expo push token so the server can push new work orders. */
export async function registerPushToken(token: string, platform: "android" | "ios"): Promise<void> {
  const { url, token: auth } = authContext();
  const res = await fetch(`${url}/auth/push-token`, {
    method: "POST",
    headers: { ...baseHeaders, Authorization: `Bearer ${auth}`, "content-type": "application/json" },
    body: JSON.stringify({ token, platform }),
  });
  if (res.status === 401) throw await unauthorized(res);
  if (!res.ok) throw new Error(`push-token ${res.status}`);
}
