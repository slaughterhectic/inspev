import * as FileSystem from "expo-file-system/legacy";
import type { AnswerValue, ChecklistTemplate, OrdemServicoSummary } from "@inspev/schema";
import { getDb, kvGet, kvSet } from "./db";

export type LocalPhoto = { uri: string; mimeType: string };

/** One captured photo tied to its question's `photoSlots` index + label. The
 * index is what the upload URL needs; the label is what travels in the final
 * answer payload (`Answer.photos[].slot`). */
export type LocalAnswerPhoto = { slotIndex: number; slotLabel: string; photo: LocalPhoto };

export type LocalAnswer = {
  questionId: string;
  value: AnswerValue | null;
  /** Measured number for a numeric question; null otherwise. */
  numberValue: number | null;
  /** Free-text content for a texto_livre question; null otherwise. */
  textValue: string | null;
  note: string | null;
  photos: LocalAnswerPhoto[];
};
export type LocalResponse = {
  id: string;
  /** The assigned OS this inspection fulfils (a fill is always started from one). */
  ordemServicoId: string;
  templateId: string;
  templateVersion: number;
  vehiclePlate: string;
  vehicleChassis: string;
  startedAt: string;
  completedAt: string;
  answers: LocalAnswer[];
  /** On-site ambient readings and per-stage start times, copied onto the laudo. */
  ambiente?: { temperatura: number | null; umidade: number | null };
  horarios?: Record<string, string>;
  /** The inspector's drawn signature (SVG path in its own box); signedAt ISO. */
  inspectorSignature?: { path: string; width: number; height: number; signedAt: string };
  /**
   * The order as it was when submitted — the queue card shows it while the
   * inspection waits to send (the worklist cache drops the order on submit),
   * and "Voltar a editar" restores it.
   */
  ordem?: OrdemServicoSummary;
  /** Fill-screen state, so "Voltar a editar" reopens exactly where it was. */
  templateName?: string;
  visitedStageIds?: string[];
  /** Edited again after being queued ("Voltar a editar"). */
  reopened?: boolean;
};

// ---- assigned-OS worklist cache (pull-only) ----

/** Replace the cached worklist with the freshly pulled set — an OS that's no
 * longer assigned (finished, reassigned) drops off so it can't be re-filled. */
export async function cacheAssignedOrdens(ordens: OrdemServicoSummary[]): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync("DELETE FROM ordens");
    for (const o of ordens) {
      await db.runAsync(
        "INSERT OR REPLACE INTO ordens (id, data, cached_at) VALUES (?, ?, ?)",
        o.id,
        JSON.stringify(o),
        now,
      );
    }
  });
}

/** Caches (or re-caches) a single OS without touching the rest of the worklist
 * — used right after a work-order-QR claim, before a full `syncDown()` runs. */
export async function cacheOrdem(o: OrdemServicoSummary): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "INSERT OR REPLACE INTO ordens (id, data, cached_at) VALUES (?, ?, ?)",
    o.id,
    JSON.stringify(o),
    new Date().toISOString(),
  );
}

export async function deleteCachedOrdem(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync("DELETE FROM ordens WHERE id = ?", id);
}

export async function getCachedOrdens(): Promise<OrdemServicoSummary[]> {
  const db = await getDb();
  // An OS already inspected on this phone is done, even if the server copy
  // still says "atribuída" (not pushed yet, or a pull raced the push).
  const rows = await db.getAllAsync<{ data: string }>(
    "SELECT data FROM ordens WHERE id NOT IN (SELECT json_extract(data, '$.ordemServicoId') FROM responses WHERE json_extract(data, '$.ordemServicoId') IS NOT NULL)",
  );
  return rows.map((r) => JSON.parse(r.data) as OrdemServicoSummary);
}

export async function getCachedOrdem(id: string): Promise<OrdemServicoSummary | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ data: string }>("SELECT data FROM ordens WHERE id = ?", id);
  return row ? (JSON.parse(row.data) as OrdemServicoSummary) : null;
}

// ---- templates cache (pull-only) ----

export async function cacheTemplate(t: ChecklistTemplate): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "INSERT OR REPLACE INTO templates (id, data, cached_at) VALUES (?, ?, ?)",
    t.id,
    JSON.stringify(t),
    new Date().toISOString(),
  );
}

export async function getCachedTemplates(): Promise<ChecklistTemplate[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ data: string }>("SELECT data FROM templates");
  return rows.map((r) => JSON.parse(r.data) as ChecklistTemplate);
}

export async function getCachedTemplate(id: string): Promise<ChecklistTemplate | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ data: string }>(
    "SELECT data FROM templates WHERE id = ?",
    id,
  );
  return row ? (JSON.parse(row.data) as ChecklistTemplate) : null;
}

// ---- response queue (push-only) ----

const PHOTO_DIR = `${FileSystem.documentDirectory}pending-photos/`;

// Photos from the camera live in a cache dir that the OS may evict; copy each
// into app storage so a queued inspection still has its photos days later.
// Keyed by slotIndex (not label) so distinct slots on the same question never
// collide on disk.
const extFor = (mimeType: string) => (mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg");

async function persistPhoto(
  responseId: string,
  questionId: string,
  slotIndex: number,
  photo: LocalPhoto,
): Promise<string> {
  const dir = `${PHOTO_DIR}${responseId}/${questionId}`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const dest = `${dir}/${slotIndex}.${extFor(photo.mimeType)}`;
  // A reopened inspection ("Voltar a editar") already has its photos here.
  if (photo.uri !== dest) {
    await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => {});
    await FileSystem.copyAsync({ from: photo.uri, to: dest });
  }
  return dest;
}

const DRAFT_PHOTO_DIR = `${FileSystem.documentDirectory}draft-photos/`;

/**
 * Copies a just-taken photo out of the camera cache (which Android may clear)
 * into app storage, so an in-progress inspection keeps its photos even if the
 * app is closed for hours. Each shot gets a new file, so retaking never shows
 * a stale cached image.
 */
export async function keepDraftPhoto(draftId: string, questionId: string, slotIndex: number, photo: LocalPhoto): Promise<LocalPhoto> {
  try {
    const dir = `${DRAFT_PHOTO_DIR}${draftId}/${questionId}`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    const dest = `${dir}/${slotIndex}-${Date.now()}.${extFor(photo.mimeType)}`;
    await FileSystem.copyAsync({ from: photo.uri, to: dest });
    return { uri: dest, mimeType: photo.mimeType };
  } catch {
    return photo; // keep the cache uri rather than lose the shot
  }
}

async function deleteDraftPhotos(draftId: string): Promise<void> {
  await FileSystem.deleteAsync(`${DRAFT_PHOTO_DIR}${draftId}`, { idempotent: true }).catch(() => {});
}

export async function saveLocalResponse(input: LocalResponse): Promise<void> {
  const answers: LocalAnswer[] = [];
  for (const a of input.answers) {
    const photos: LocalAnswerPhoto[] = [];
    for (const p of a.photos) {
      const uri = await persistPhoto(input.id, a.questionId, p.slotIndex, p.photo);
      photos.push({ ...p, photo: { uri, mimeType: p.photo.mimeType } });
    }
    answers.push({ ...a, photos });
  }
  const db = await getDb();
  await db.runAsync(
    "INSERT OR REPLACE INTO responses (id, data, synced, created_at, state, attempts, next_attempt_at, last_error, error_code) VALUES (?, ?, 0, ?, 'pending', 0, NULL, NULL, NULL)",
    input.id,
    JSON.stringify({ ...input, answers }),
    new Date().toISOString(),
  );
  await deleteDraftPhotos(input.id);
}

/**
 * Inspections to send now: pending (not "needs attention") and due. `force`
 * ignores the back-off wait — used when the connection just came back or the
 * inspector tapped "Enviar agora".
 */
export async function listPendingResponses(opts: { force?: boolean } = {}): Promise<LocalResponse[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ data: string }>(
    opts.force
      ? "SELECT data FROM responses WHERE synced = 0 AND state = 'pending' ORDER BY created_at"
      : "SELECT data FROM responses WHERE synced = 0 AND state = 'pending' AND (next_attempt_at IS NULL OR next_attempt_at <= ?) ORDER BY created_at",
    ...(opts.force ? [] : [new Date().toISOString()]),
  );
  return rows.map((r) => JSON.parse(r.data) as LocalResponse);
}

/** Retry schedule after a failed send: 30 s, 1, 2, 5 min — then every 5 min, forever. */
export const RETRY_DELAYS_MS = [30_000, 60_000, 120_000, 300_000];
export const retryDelay = (attempts: number): number =>
  RETRY_DELAYS_MS[Math.min(Math.max(attempts, 1), RETRY_DELAYS_MS.length) - 1]!;

/** A temporary failure (no signal, timeout, server down): try again later. */
export async function markRetry(id: string, error: string): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ attempts: number }>("SELECT attempts FROM responses WHERE id = ?", id);
  const attempts = (row?.attempts ?? 0) + 1;
  await db.runAsync(
    "UPDATE responses SET attempts = ?, next_attempt_at = ?, last_error = ?, error_code = NULL WHERE id = ?",
    attempts,
    new Date(Date.now() + retryDelay(attempts)).toISOString(),
    error,
    id,
  );
}

/** A permanent refusal: stop retrying until the inspector decides. */
export async function markAttention(id: string, error: string, code: string | null): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "UPDATE responses SET state = 'attention', last_error = ?, error_code = ?, next_attempt_at = NULL WHERE id = ?",
    error,
    code,
    id,
  );
}

/** "Tentar de novo" on a refused one, or a fresh connection: due immediately. */
export async function retryNow(id?: string): Promise<void> {
  const db = await getDb();
  if (id) {
    await db.runAsync(
      "UPDATE responses SET state = 'pending', next_attempt_at = NULL, error_code = NULL WHERE id = ? AND synced = 0",
      id,
    );
  } else {
    await db.runAsync("UPDATE responses SET next_attempt_at = NULL WHERE synced = 0 AND state = 'pending'");
  }
}

/** When the next automatic attempt is due (null = nothing waiting). */
export async function nextAttemptAt(): Promise<Date | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ at: string | null; n: number }>(
    "SELECT min(coalesce(next_attempt_at, '')) AS at, count(*) AS n FROM responses WHERE synced = 0 AND state = 'pending'",
  );
  if (!row || row.n === 0) return null;
  return row.at ? new Date(row.at) : new Date();
}

export type QueuedResponse = {
  response: LocalResponse;
  state: "pending" | "attention";
  attempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  errorCode: string | null;
  createdAt: string;
};

/** Every inspection still on the phone (not confirmed by the server), oldest first. */
export async function listQueuedResponses(): Promise<QueuedResponse[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    data: string;
    state: string;
    attempts: number;
    next_attempt_at: string | null;
    last_error: string | null;
    error_code: string | null;
    created_at: string;
  }>(
    "SELECT data, state, attempts, next_attempt_at, last_error, error_code, created_at FROM responses WHERE synced = 0 ORDER BY created_at",
  );
  return rows.map((r) => ({
    response: JSON.parse(r.data) as LocalResponse,
    state: r.state === "attention" ? "attention" : "pending",
    attempts: r.attempts,
    nextAttemptAt: r.next_attempt_at,
    lastError: r.last_error,
    errorCode: r.error_code,
    createdAt: r.created_at,
  }));
}

/**
 * What the phone holds for an order — the single check every way into the fill
 * screen goes through (list, QR re-scan, notification), so an order can never
 * get a second inspection while the first one waits to send.
 */
export type LocalOrderState =
  | { kind: "queued"; responseId: string; state: "pending" | "attention" }
  | { kind: "draft"; draftId: string }
  | { kind: "none" };

export async function getLocalOrderState(ordemServicoId: string): Promise<LocalOrderState> {
  const db = await getDb();
  const queued = await db.getFirstAsync<{ id: string; state: string }>(
    "SELECT id, state FROM responses WHERE synced = 0 AND json_extract(data, '$.ordemServicoId') = ? ORDER BY created_at DESC",
    ordemServicoId,
  );
  if (queued) return { kind: "queued", responseId: queued.id, state: queued.state === "attention" ? "attention" : "pending" };
  const draft = await db.getFirstAsync<{ id: string }>(
    "SELECT id FROM drafts WHERE json_extract(data, '$.ordemServicoId') = ? ORDER BY updated_at DESC",
    ordemServicoId,
  );
  if (draft) return { kind: "draft", draftId: draft.id };
  return { kind: "none" };
}

/**
 * "Voltar a editar": turn a queued (not yet sent) inspection back into a draft
 * with the **same id**, keeping answers, photos and readings. The signature is
 * dropped — the content may change, so it's signed again on submit. The caller
 * must hold the sync lock so this can't race an upload of the same inspection.
 */
export async function reopenAsDraft(responseId: string): Promise<LocalDraft | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ data: string }>("SELECT data FROM responses WHERE id = ? AND synced = 0", responseId);
  if (!row) return null;
  const r = JSON.parse(row.data) as LocalResponse;
  const draft: LocalDraft = {
    id: r.id,
    ordemServicoId: r.ordemServicoId,
    templateId: r.templateId,
    templateName: r.templateName ?? "",
    templateVersion: r.templateVersion,
    vehiclePlate: r.vehiclePlate,
    vehicleChassis: r.vehicleChassis,
    startedAt: r.startedAt,
    currentStageId: null,
    visitedStageIds: r.visitedStageIds,
    ambiente: {
      temperatura: r.ambiente?.temperatura != null ? String(r.ambiente.temperatura) : "",
      umidade: r.ambiente?.umidade != null ? String(r.ambiente.umidade) : "",
    },
    horarios: r.horarios,
    reopened: true,
    answers: Object.fromEntries(
      r.answers.map((a) => [
        a.questionId,
        {
          value: a.value,
          numberValue: a.numberValue,
          textValue: a.textValue,
          note: a.note ?? "",
          photos: Object.fromEntries(a.photos.map((p) => [p.slotIndex, p.photo])),
        },
      ]),
    ),
  };
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      "INSERT OR REPLACE INTO drafts (id, data, updated_at) VALUES (?, ?, ?)",
      draft.id,
      JSON.stringify(draft),
      new Date().toISOString(),
    );
    // Delete the queue row but keep its photo files — the draft points at them.
    await db.runAsync("DELETE FROM responses WHERE id = ?", responseId);
    if (r.ordem) {
      await db.runAsync(
        "INSERT OR REPLACE INTO ordens (id, data, cached_at) VALUES (?, ?, ?)",
        r.ordem.id,
        JSON.stringify(r.ordem),
        new Date().toISOString(),
      );
    }
  });
  return draft;
}

// ---- "inspection started" events (sent when online) ----

const STARTS_KEY = "pendingStarts";

export async function queueStart(ordemServicoId: string): Promise<void> {
  const list = await kvGet<string[]>(STARTS_KEY, []);
  if (!list.includes(ordemServicoId)) await kvSet(STARTS_KEY, [...list, ordemServicoId]);
}
export async function listQueuedStarts(): Promise<string[]> {
  return kvGet<string[]>(STARTS_KEY, []);
}
export async function clearQueuedStart(ordemServicoId: string): Promise<void> {
  const list = await kvGet<string[]>(STARTS_KEY, []);
  await kvSet(STARTS_KEY, list.filter((id) => id !== ordemServicoId));
}

export type StoredResponse = { response: LocalResponse; synced: boolean; createdAt: string };

/** Every filled inspection on the device — pending first, then most recent. */
export async function listAllResponses(): Promise<StoredResponse[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ data: string; synced: number; created_at: string }>(
    "SELECT data, synced, created_at FROM responses ORDER BY synced ASC, created_at DESC",
  );
  return rows.map((r) => ({
    response: JSON.parse(r.data) as LocalResponse,
    synced: r.synced === 1,
    createdAt: r.created_at,
  }));
}

export async function countPendingResponses(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>(
    "SELECT count(*) AS n FROM responses WHERE synced = 0",
  );
  return row?.n ?? 0;
}

export async function countAttentionResponses(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ n: number }>(
    "SELECT count(*) AS n FROM responses WHERE synced = 0 AND state = 'attention'",
  );
  return row?.n ?? 0;
}

// ---- drafts (in-progress fills, saved per stage) ----

/** One answered/partially-answered question while a fill is in progress. */
export type DraftAnswer = {
  value?: AnswerValue | null;
  /** Measured number for a numeric question (undefined until entered). */
  numberValue?: number | null;
  /** Free-text content for a texto_livre question. */
  textValue?: string | null;
  note: string;
  /** Keyed by the question's `photoSlots` index. */
  photos: Record<number, LocalPhoto>;
};

/**
 * A fill in progress. Photos keep their local ImagePicker `uri` (not yet copied
 * into app storage — that happens on final send via `saveLocalResponse`), so a
 * long-abandoned draft may lose its photos if the OS evicts the camera cache.
 */
export type LocalDraft = {
  id: string;
  /** The assigned OS this in-progress fill belongs to. */
  ordemServicoId: string;
  templateId: string;
  templateName: string;
  templateVersion: number;
  vehiclePlate: string;
  vehicleChassis: string;
  startedAt: string;
  currentStageId: string | null;
  /** Stages the operator has opened at least once (so unvisited ones show no status). */
  visitedStageIds?: string[];
  /** Keyed by questionId. */
  answers: Record<string, DraftAnswer>;
  /** Raw ambient inputs (kept as typed) and stage start times. */
  ambiente?: { temperatura: string; umidade: string };
  horarios?: Record<string, string>;
  /** Came back from the send queue via "Voltar a editar". */
  reopened?: boolean;
};

export async function saveDraft(draft: LocalDraft): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "INSERT OR REPLACE INTO drafts (id, data, updated_at) VALUES (?, ?, ?)",
    draft.id,
    JSON.stringify(draft),
    new Date().toISOString(),
  );
}

export async function getDraft(id: string): Promise<LocalDraft | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ data: string }>("SELECT data FROM drafts WHERE id = ?", id);
  return row ? (JSON.parse(row.data) as LocalDraft) : null;
}

export type StoredDraft = { draft: LocalDraft; updatedAt: string };

/** In-progress fills, most recently touched first. */
export async function listDrafts(): Promise<StoredDraft[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ data: string; updated_at: string }>(
    "SELECT data, updated_at FROM drafts ORDER BY updated_at DESC",
  );
  return rows.map((r) => ({ draft: JSON.parse(r.data) as LocalDraft, updatedAt: r.updated_at }));
}

export async function deleteDraft(id: string, opts: { photos?: boolean } = {}): Promise<void> {
  const db = await getDb();
  await db.runAsync("DELETE FROM drafts WHERE id = ?", id);
  if (opts.photos) {
    await deleteDraftPhotos(id);
    await FileSystem.deleteAsync(`${PHOTO_DIR}${id}`, { idempotent: true }).catch(() => {});
  }
}

export async function markResponseSynced(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync("UPDATE responses SET synced = 1 WHERE id = ?", id);
  await FileSystem.deleteAsync(`${PHOTO_DIR}${id}`, { idempotent: true }).catch(() => {});
}

/**
 * Drop a queued inspection and its photos. The escape hatch for a response that
 * can never sync — e.g. it references a template/questions that no longer exist
 * on the server — which would otherwise block the queue forever.
 */
export async function deleteResponse(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync("DELETE FROM responses WHERE id = ?", id);
  await FileSystem.deleteAsync(`${PHOTO_DIR}${id}`, { idempotent: true }).catch(() => {});
}
