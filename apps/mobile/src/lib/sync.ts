import * as Network from "expo-network";
import { isValidPlate, normalizePlate, normalizeChassis, type OrdemServicoSummary } from "@inspev/schema";
import { fetchAssignedOrdens, fetchTemplate, submitResponse, uploadPhoto, verifySession, UnauthorizedError } from "./api";
import {
  cacheAssignedOrdens,
  cacheTemplate,
  getCachedTemplate,
  listPendingResponses,
  markResponseSynced,
  type LocalResponse,
} from "./offline";
import { processWorklist } from "./notifications";
import { updateSessionInspector } from "./session";

/** Progress of pushing one queued inspection: photos first, then the response itself. */
export type PushProgress =
  | { phase: "photos"; responseId: string; done: number; total: number }
  | { phase: "response"; responseId: string };

export async function isOnline(): Promise<boolean> {
  try {
    const s = await Network.getNetworkStateAsync();
    return Boolean(s.isConnected && s.isInternetReachable !== false);
  } catch {
    return false;
  }
}

/**
 * Refresh the worklist: pull the OSes assigned to this device, then cache the
 * checklist each one references so the fill screen works offline. Inspections
 * are assigned now, so we pull only the templates in play — not every checklist.
 */
export async function syncDown(): Promise<OrdemServicoSummary[]> {
  const ordens = await fetchAssignedOrdens();
  await cacheAssignedOrdens(ordens);
  const templateIds = [...new Set(ordens.map((o) => o.checklistTemplateId).filter((id): id is string => Boolean(id)))];
  for (const id of templateIds) {
    await cacheTemplate(await fetchTemplate(id));
  }
  return processWorklist(ordens);
}

/**
 * Live-update refresh (triggered by the server's change stream): pull the
 * worklist, but download only checklists not cached yet — a full `syncDown`
 * on open/pull-to-refresh still refreshes the cached ones.
 */
export async function refreshWorklist(): Promise<OrdemServicoSummary[]> {
  const ordens = await fetchAssignedOrdens();
  await cacheAssignedOrdens(ordens);
  const templateIds = [...new Set(ordens.map((o) => o.checklistTemplateId).filter((id): id is string => Boolean(id)))];
  for (const id of templateIds) {
    if (!(await getCachedTemplate(id))) await cacheTemplate(await fetchTemplate(id));
  }
  return processWorklist(ordens);
}

async function pushResponse(local: LocalResponse, onProgress?: (p: PushProgress) => void): Promise<void> {
  // Upload every captured photo first so each answer can carry its server-side
  // paths. Both the upload (PUT, keyed by slot index) and the response POST are
  // idempotent on the client id, so a re-sync of a partially-pushed response is
  // safe — a photo already on the server is simply overwritten with the same bytes.
  const answers = [];
  const totalPhotos = local.answers.reduce((n, a) => n + a.photos.length, 0);
  let donePhotos = 0;
  if (totalPhotos > 0) onProgress?.({ phase: "photos", responseId: local.id, done: 0, total: totalPhotos });
  for (const a of local.answers) {
    const photos = [];
    for (const p of a.photos) {
      const photoPath = await uploadPhoto(local.id, a.questionId, p.slotIndex, p.photo.uri, p.photo.mimeType);
      photos.push({ slot: p.slotLabel, photoPath });
      donePhotos++;
      onProgress?.({ phase: "photos", responseId: local.id, done: donePhotos, total: totalPhotos });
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
  onProgress?.({ phase: "response", responseId: local.id });
  await submitResponse({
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
}

export type SyncResult = {
  synced: number;
  failed: number;
  error?: string;
  /** OSes that appeared on this device for the first time during this sync. */
  newOrdens?: OrdemServicoSummary[];
};

export async function syncUp(onProgress?: (p: PushProgress) => void): Promise<SyncResult> {
  let synced = 0;
  let failed = 0;
  let error: string | undefined;
  for (const local of await listPendingResponses()) {
    try {
      await pushResponse(local, onProgress);
      synced++;
    } catch (e) {
      // A 401 means the token is dead (revoked/expired) — every push would fail.
      // Abort and bubble up so the app locks; the queued data stays untouched.
      if (e instanceof UnauthorizedError) throw e;
      failed++;
      // Keep the first failure's message so the UI can say *why*, not just "falhou".
      if (!error) error = e instanceof Error ? e.message : String(e);
    }
  }
  return { synced, failed, error };
}

/**
 * Verify the token, pull templates, then push queued responses. No-op when
 * offline. Throws `UnauthorizedError` if the device token is no longer valid.
 *
 * The verify step matters because reads (`/checklists`) accept a device token
 * too, and an empty queue never hits a push — without it a pull-to-refresh on a
 * revoked device would silently succeed instead of locking the app out.
 */
export async function sync(opts: { onProgress?: (p: PushProgress) => void } = {}): Promise<SyncResult | null> {
  if (!(await isOnline())) return null;
  const me = await verifySession();
  await updateSessionInspector({ id: me.inspector.id, name: me.inspector.name, hasSignature: me.inspector.hasSignature }).catch(() => {});
  // Push first, then pull: pulling first re-cached a just-submitted OS as
  // still "atribuída" (the server hadn't received it yet), so it lingered in
  // the queue until the next refresh.
  const pushed = await syncUp(opts.onProgress);
  const newOrdens = await syncDown().catch((e) => {
    if (e instanceof UnauthorizedError) throw e;
    return [] as OrdemServicoSummary[];
  });
  return { ...pushed, newOrdens };
}
