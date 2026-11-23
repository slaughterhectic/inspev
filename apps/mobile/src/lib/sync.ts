import * as Network from "expo-network";
import { isValidPlate, normalizePlate, normalizeChassis, type OrdemServicoSummary } from "@inspev/schema";
import {
  ApiError,
  fetchAssignedOrdens,
  fetchTemplate,
  startOrdem,
  submitResponse,
  uploadPhoto,
  verifySession,
  UnauthorizedError,
} from "./api";
import {
  cacheAssignedOrdens,
  cacheTemplate,
  clearQueuedStart,
  getCachedTemplate,
  listPendingResponses,
  listQueuedStarts,
  markAttention,
  markResponseSynced,
  markRetry,
  queueStart,
  type LocalResponse,
} from "./offline";
import { processWorklist } from "./notifications";
import { updateSessionInspector } from "./session";

/** Progress of pushing one queued inspection: photos first, then the response itself. */
export type PushProgress =
  | { phase: "photos"; responseId: string; done: number; total: number }
  | { phase: "response"; responseId: string };

// ---- tiny event hub: the queue screen and the fill screen listen ----

type Events = {
  /** An upload started/advanced/finished (null = nothing being sent). */
  progress: PushProgress | null;
  /** A checklist was re-downloaded because the office edited it. */
  templateUpdated: { templateId: string; version: number };
  /** The local queue changed (sent, refused, retried) — reload lists. */
  queueChanged: null;
  /** Something the inspector should know about (shown as a toast). */
  notice: string;
};
type Listener<K extends keyof Events> = (payload: Events[K]) => void;
const listeners: { [K in keyof Events]: Set<Listener<K>> } = {
  progress: new Set(),
  templateUpdated: new Set(),
  queueChanged: new Set(),
  notice: new Set(),
};
export function onSyncEvent<K extends keyof Events>(event: K, fn: Listener<K>): () => void {
  listeners[event].add(fn);
  return () => listeners[event].delete(fn);
}
function emit<K extends keyof Events>(event: K, payload: Events[K]): void {
  for (const fn of listeners[event]) {
    try {
      fn(payload);
    } catch {
      // a listener's bug must never break a sync
    }
  }
}

let currentProgress: PushProgress | null = null;
/** What is being uploaded right now, for screens that mount mid-upload. */
export const getCurrentProgress = () => currentProgress;
function setProgress(p: PushProgress | null) {
  currentProgress = p;
  emit("progress", p);
}

export async function isOnline(): Promise<boolean> {
  try {
    const s = await Network.getNetworkStateAsync();
    return Boolean(s.isConnected && s.isInternetReachable !== false);
  } catch {
    return false;
  }
}

/**
 * Re-download any checklist whose cached copy is older than the version the
 * server reports for an order (the office edited it), or that isn't cached.
 * `all` refreshes every referenced checklist regardless.
 */
async function refreshTemplates(ordens: OrdemServicoSummary[], all: boolean): Promise<void> {
  const wanted = new Map<string, number | null>();
  for (const o of ordens) {
    if (o.checklistTemplateId) wanted.set(o.checklistTemplateId, o.checklistVersion ?? null);
  }
  for (const [id, version] of wanted) {
    const cached = await getCachedTemplate(id);
    const stale = !cached || all || (version != null && cached.version < version);
    if (!stale) continue;
    const fresh = await fetchTemplate(id);
    await cacheTemplate(fresh);
    if (cached && fresh.version > cached.version) {
      emit("templateUpdated", { templateId: id, version: fresh.version });
    }
  }
}

/** Pull the OSes assigned to this device and cache every checklist they use. */
export async function syncDown(): Promise<OrdemServicoSummary[]> {
  const ordens = await fetchAssignedOrdens();
  await cacheAssignedOrdens(ordens);
  await refreshTemplates(ordens, true);
  return processWorklist(ordens);
}

/**
 * Live-update refresh (server change stream): pull the worklist and download
 * only checklists that are missing or were edited since they were cached.
 */
export async function refreshWorklist(): Promise<OrdemServicoSummary[]> {
  const ordens = await fetchAssignedOrdens();
  await cacheAssignedOrdens(ordens);
  await refreshTemplates(ordens, false);
  return processWorklist(ordens);
}

async function pushResponse(local: LocalResponse): Promise<void> {
  // Upload every captured photo first so each answer can carry its server-side
  // paths. Both the upload (PUT, keyed by slot index) and the response POST are
  // idempotent on the client id, so a re-sync of a partially-pushed response is
  // safe — a photo already on the server is simply overwritten with the same bytes.
  const answers = [];
  const totalPhotos = local.answers.reduce((n, a) => n + a.photos.length, 0);
  let donePhotos = 0;
  if (totalPhotos > 0) setProgress({ phase: "photos", responseId: local.id, done: 0, total: totalPhotos });
  for (const a of local.answers) {
    const photos = [];
    for (const p of a.photos) {
      const photoPath = await uploadPhoto(local.id, a.questionId, p.slotIndex, p.photo.uri, p.photo.mimeType);
      photos.push({ slot: p.slotLabel, photoPath });
      donePhotos++;
      setProgress({ phase: "photos", responseId: local.id, done: donePhotos, total: totalPhotos });
    }
    answers.push({
      questionId: a.questionId,
      value: a.value,
      numberValue: a.numberValue,
      textValue: a.textValue,
      note: a.note,
      photos,
    });
  }
  // Send the plate only if it passes the same strict check the server enforces;
  // otherwise null (which the server accepts). This keeps a legacy queued response
  // with a blank/invalid plate from being rejected forever by the response schema.
  const plate = isValidPlate(local.vehiclePlate) ? normalizePlate(local.vehiclePlate) : null;
  const chassis = local.vehicleChassis ? normalizeChassis(local.vehicleChassis) : "";
  setProgress({ phase: "response", responseId: local.id });
  const { created } = await submitResponse({
    id: local.id,
    ordemServicoId: local.ordemServicoId,
    templateId: local.templateId,
    templateVersion: local.templateVersion,
    vehiclePlate: plate,
    vehicleChassis: chassis.length >= 11 ? chassis : null,
    startedAt: new Date(local.startedAt),
    completedAt: new Date(local.completedAt),
    answers,
    ...(local.ambiente ? { ambiente: local.ambiente } : {}),
    ...(local.horarios ? { horarios: local.horarios } : {}),
    ...(local.inspectorSignature
      ? { inspectorSignature: { ...local.inspectorSignature, signedAt: new Date(local.inspectorSignature.signedAt) } }
      : {}),
  });
  await markResponseSynced(local.id);
  if (!created && local.reopened) {
    // The server had already received the first version (its answer was lost
    // to a dropped connection) before the inspector reopened it.
    emit("notice", "O escritório já tinha recebido esta inspeção antes da edição — as alterações não foram aplicadas.");
  }
}

/**
 * A refusal that won't fix itself by retrying: the server answered 4xx (other
 * than 401, handled separately; 408/429 are "try later"). Everything else — no
 * signal, timeout, 5xx — is temporary.
 */
export function isPermanentFailure(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429;
}

export type SyncResult = {
  synced: number;
  failed: number;
  /** Refused for good — now "Precisa de atenção" on the queue. */
  refused: number;
  error?: string;
  /** Machine code of the first refusal (e.g. "os_reassigned"), for the submit dialog. */
  errorCode?: string;
  /** OSes that appeared on this device for the first time during this sync. */
  newOrdens?: OrdemServicoSummary[];
};

async function syncUp(force: boolean): Promise<SyncResult> {
  let synced = 0;
  let failed = 0;
  let refused = 0;
  let error: string | undefined;
  let errorCode: string | undefined;
  try {
    for (const local of await listPendingResponses({ force })) {
      try {
        await pushResponse(local);
        synced++;
      } catch (e) {
        // A 401 means the token is dead (revoked/expired) — every push would fail.
        // Abort and bubble up so the app locks; the queued data stays untouched.
        if (e instanceof UnauthorizedError) throw e;
        const message = e instanceof Error ? e.message : String(e);
        if (isPermanentFailure(e)) {
          refused++;
          await markAttention(local.id, message, e.code ?? null);
          errorCode ??= e.code;
        } else {
          failed++;
          await markRetry(local.id, message);
        }
        // Keep the first failure's message so the UI can say *why*.
        error ??= message;
      }
    }
  } finally {
    setProgress(null);
    emit("queueChanged", null);
  }
  return { synced, failed, refused, error, errorCode };
}

/** Tell the server which orders were opened for inspection (queued while offline). */
async function flushStarts(): Promise<void> {
  for (const id of await listQueuedStarts()) {
    try {
      await startOrdem(id);
      await clearQueuedStart(id);
    } catch (e) {
      if (e instanceof UnauthorizedError) throw e;
      // Refused (order gone / reassigned): nothing to tell any more.
      if (isPermanentFailure(e)) await clearQueuedStart(id);
      else return; // offline — keep the rest for next time
    }
  }
}

/**
 * The inspector opened an order to inspect it: tell the office now if there's
 * signal, otherwise on the next sync. Never throws.
 */
export async function reportStarted(ordemServicoId: string): Promise<void> {
  await queueStart(ordemServicoId);
  if (!(await isOnline())) return;
  await withLock(() => flushStarts()).catch(() => {});
}

// ---- single-flight lock ----
// Only one sync runs at a time, so the reconnect listener, the retry timer,
// pull-to-refresh, "Enviar agora" and the submit screen can never upload the
// same inspection twice in parallel, and "Voltar a editar" can't race an upload.

let chain: Promise<unknown> = Promise.resolve();
let running = 0;
export const isSyncRunning = () => running > 0;

export function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(async () => {
    running++;
    try {
      return await fn();
    } finally {
      running--;
    }
  });
  chain = next.catch(() => {});
  return next;
}

/**
 * Verify the token, push queued responses, then pull the worklist. No-op when
 * offline. Throws `UnauthorizedError` if the device token is no longer valid.
 * Calls are serialized: a call made while another sync runs waits for it and
 * then runs again, so it always covers what was queued before it was called.
 *
 * The verify step matters because reads accept a device token too, and an
 * empty queue never hits a push — without it a pull-to-refresh on a revoked
 * device would silently succeed instead of locking the app out.
 */
export function sync(opts: { force?: boolean } = {}): Promise<SyncResult | null> {
  return withLock(async () => {
    if (!(await isOnline())) return null;
    const me = await verifySession();
    await updateSessionInspector({ id: me.inspector.id, name: me.inspector.name, hasSignature: me.inspector.hasSignature }).catch(() => {});
    await flushStarts();
    // Push first, then pull: pulling first re-cached a just-submitted OS as
    // still "atribuída" (the server hadn't received it yet), so it lingered in
    // the queue until the next refresh.
    const pushed = await syncUp(opts.force ?? false);
    const newOrdens = await syncDown().catch((e) => {
      if (e instanceof UnauthorizedError) throw e;
      return [] as OrdemServicoSummary[];
    });
    return { ...pushed, newOrdens };
  });
}
