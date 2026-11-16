import * as Network from "expo-network";
import { isValidPlate, normalizePlate, normalizeChassis } from "@inspec/schema";
import { fetchAssignedOrdens, fetchTemplate, submitResponse, uploadPhoto, verifySession, UnauthorizedError } from "./api";
import {
  cacheAssignedOrdens,
  cacheTemplate,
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

async function pushResponse(local: LocalResponse): Promise<void> {
  // Upload photos first so each answer can carry its server-side path. Both the
  // upload (PUT) and the response POST are idempotent on the client id, so a
  // re-sync of a partially-pushed response is safe.
  const photoPaths: Record<string, string> = {};
  for (const a of local.answers) {
    if (a.photo) {
      photoPaths[a.questionId] = await uploadPhoto(local.id, a.questionId, a.photo.uri, a.photo.mimeType);
    }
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
    answers: local.answers.map((a) => ({
      questionId: a.questionId,
      value: a.value,
      numberValue: a.numberValue,
      note: a.note,
      photoPath: photoPaths[a.questionId] ?? null,
    })),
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
 * The verify step matters because reads (`/checklists`) are open and an empty
 * queue never hits an authenticated endpoint — without it a pull-to-refresh on a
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
