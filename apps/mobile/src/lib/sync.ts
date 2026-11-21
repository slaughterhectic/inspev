import * as Network from "expo-network";
import { isValidPlate, normalizePlate, normalizeChassis } from "@inspev/schema";
import { fetchAssignedOrdens, fetchTemplate, submitResponse, uploadPhoto, verifySession, UnauthorizedError } from "./api";
import {
  cacheAssignedOrdens,
  cacheTemplate,
  getCachedTemplate,
  listPendingResponses,
  markResponseSynced,
  type LocalResponse,
} from "./offline";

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
export async function syncDown(): Promise<void> {
  const ordens = await fetchAssignedOrdens();
  await cacheAssignedOrdens(ordens);
  const templateIds = [...new Set(ordens.map((o) => o.checklistTemplateId).filter((id): id is string => Boolean(id)))];
  for (const id of templateIds) {
    await cacheTemplate(await fetchTemplate(id));
  }
}

/**
 * Live-update refresh (triggered by the server's change stream): pull the
 * worklist, but download only checklists not cached yet — a full `syncDown`
 * on open/pull-to-refresh still refreshes the cached ones.
 */
export async function refreshWorklist(): Promise<void> {
  const ordens = await fetchAssignedOrdens();
  await cacheAssignedOrdens(ordens);
  const templateIds = [...new Set(ordens.map((o) => o.checklistTemplateId).filter((id): id is string => Boolean(id)))];
  for (const id of templateIds) {
    if (!(await getCachedTemplate(id))) await cacheTemplate(await fetchTemplate(id));
  }
}

async function pushResponse(local: LocalResponse): Promise<void> {
  // Upload every captured photo first so each answer can carry its server-side
  // paths. Both the upload (PUT, keyed by slot index) and the response POST are
  // idempotent on the client id, so a re-sync of a partially-pushed response is
  // safe — a photo already on the server is simply overwritten with the same bytes.
  const answers = [];
  for (const a of local.answers) {
    const photos = [];
    for (const p of a.photos) {
      const photoPath = await uploadPhoto(local.id, a.questionId, p.slotIndex, p.photo.uri, p.photo.mimeType);
      photos.push({ slot: p.slotLabel, photoPath });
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
  });
  await markResponseSynced(local.id);
}

export type SyncResult = { synced: number; failed: number; error?: string };

export async function syncUp(): Promise<SyncResult> {
  let synced = 0;
  let failed = 0;
  let error: string | undefined;
  for (const local of await listPendingResponses()) {
    try {
      await pushResponse(local);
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
export async function sync(): Promise<SyncResult | null> {
  if (!(await isOnline())) return null;
  await verifySession();
  await syncDown().catch((e) => {
    if (e instanceof UnauthorizedError) throw e;
  });
  return syncUp();
}
