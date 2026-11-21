import * as FileSystem from "expo-file-system/legacy";
import type { AnswerValue, ChecklistTemplate, OrdemServicoSummary } from "@inspev/schema";
import { getDb } from "./db";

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
async function persistPhoto(
  responseId: string,
  questionId: string,
  slotIndex: number,
  photo: LocalPhoto,
): Promise<string> {
  const ext = photo.mimeType.includes("png") ? "png" : photo.mimeType.includes("webp") ? "webp" : "jpg";
  const dir = `${PHOTO_DIR}${responseId}/${questionId}`;
  await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const dest = `${dir}/${slotIndex}.${ext}`;
  await FileSystem.copyAsync({ from: photo.uri, to: dest });
  return dest;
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
    "INSERT OR REPLACE INTO responses (id, data, synced, created_at) VALUES (?, ?, 0, ?)",
    input.id,
    JSON.stringify({ ...input, answers }),
    new Date().toISOString(),
  );
}

export async function listPendingResponses(): Promise<LocalResponse[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ data: string }>(
    "SELECT data FROM responses WHERE synced = 0 ORDER BY created_at",
  );
  return rows.map((r) => JSON.parse(r.data) as LocalResponse);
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

export async function deleteDraft(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync("DELETE FROM drafts WHERE id = ?", id);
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
