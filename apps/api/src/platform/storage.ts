import { join, normalize, sep } from "node:path";
import type { BunFile } from "bun";
import { config } from "./config";
import { db } from "./db";

/**
 * Inspection photos are stored as plain files under `config.photoDir`, keyed by
 * a server-derived object path (`<responseId>/<questionId>/<slot>.<ext>`). Bun
 * reads and writes them natively — no object-storage service or SDK involved.
 */
const EXTENSION_BY_CONTENT_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

export function extensionForContentType(contentType: string | undefined): string | undefined {
  const mime = contentType?.split(";")[0]?.trim().toLowerCase();
  return mime ? EXTENSION_BY_CONTENT_TYPE[mime] : undefined;
}

function resolveUnder(baseDir: string, objectPath: string): string {
  const full = normalize(join(baseDir, objectPath));
  if (full !== baseDir && !full.startsWith(baseDir + sep)) {
    throw new Error(`Refusing path outside the storage directory: ${objectPath}`);
  }
  return full;
}

export async function savePhoto(objectPath: string, data: ArrayBuffer): Promise<void> {
  await Bun.write(resolveUnder(config.photoDir, objectPath), data);
}

export function readPhoto(objectPath: string): BunFile {
  return Bun.file(resolveUnder(config.photoDir, objectPath));
}

export async function savePdf(objectPath: string, data: Uint8Array | ArrayBuffer): Promise<void> {
  await Bun.write(resolveUnder(config.pdfDir, objectPath), data);
}

export function readPdf(objectPath: string): BunFile {
  return Bun.file(resolveUnder(config.pdfDir, objectPath));
}

/**
 * Documents uploaded with online bookings. In production they go to a private
 * Supabase Storage bucket (Render's free-plan disk is wiped on every restart);
 * without Supabase credentials (local dev) they stay on disk under DOC_DIR.
 * Reads fall back to disk so files saved before the switch still open.
 */
export type StoredDocumento = { body: ReadableStream<Uint8Array>; size: number | null };

const sb = config.supabase;
const sbObjectUrl = (objectPath: string) =>
  `${sb.url}/storage/v1/object/${encodeURIComponent(sb.bucket)}/${objectPath.split("/").map(encodeURIComponent).join("/")}`;
// Legacy service_role keys are JWTs and go in both headers; the newer
// "sb_secret_…" keys must only be sent as `apikey`.
const sbHeaders = (): Record<string, string> =>
  sb.serviceKey.startsWith("sb_secret_")
    ? { apikey: sb.serviceKey }
    : { Authorization: `Bearer ${sb.serviceKey}`, apikey: sb.serviceKey };

export const documentoStorageKind = (): "supabase" | "db" | "disk" =>
  sb.url && sb.serviceKey ? "supabase" : config.docStorage === "db" ? "db" : "disk";

/** Creates the private bucket on boot if it doesn't exist yet (idempotent). */
export async function ensureDocumentoStorage(fetchImpl: typeof fetch = fetch): Promise<void> {
  if (documentoStorageKind() !== "supabase") return;
  const res = await fetchImpl(`${sb.url}/storage/v1/bucket`, {
    method: "POST",
    headers: { ...sbHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({
      id: sb.bucket,
      name: sb.bucket,
      public: false,
      file_size_limit: 10 * 1024 * 1024,
      allowed_mime_types: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
    }),
  });
  // 400/409 = already exists
  if (!res.ok && res.status !== 409 && res.status !== 400) {
    throw new Error(`Supabase Storage: could not create bucket "${sb.bucket}" (${res.status} ${await res.text()})`);
  }
}

export async function saveDocumento(
  objectPath: string,
  data: ArrayBuffer,
  contentType: string,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  if (documentoStorageKind() === "disk") {
    await Bun.write(resolveUnder(config.docDir, objectPath), data);
    return;
  }
  if (documentoStorageKind() === "db") {
    await db()`
      insert into documento_blobs (path, content_type, data)
      values (${objectPath}, ${contentType}, ${new Uint8Array(data)})
      on conflict (path) do update set data = excluded.data, content_type = excluded.content_type`;
    return;
  }
  const res = await fetchImpl(sbObjectUrl(objectPath), {
    method: "POST",
    headers: { ...sbHeaders(), "Content-Type": contentType, "x-upsert": "true", "Cache-Control": "private, max-age=3600" },
    body: data,
  });
  if (!res.ok) throw new Error(`Supabase Storage upload failed (${res.status} ${await res.text()})`);
}

export async function readDocumento(objectPath: string, fetchImpl: typeof fetch = fetch): Promise<StoredDocumento | null> {
  if (documentoStorageKind() === "supabase") {
    const res = await fetchImpl(sbObjectUrl(objectPath), { headers: sbHeaders() });
    if (res.ok && res.body) {
      const len = Number(res.headers.get("content-length"));
      return { body: res.body, size: Number.isFinite(len) && len > 0 ? len : null };
    }
    if (res.status !== 400 && res.status !== 404) {
      throw new Error(`Supabase Storage download failed (${res.status})`);
    }
  }
  // Postgres (also the place files lived before Supabase Storage was set up)
  const [row] = await db()`select data from documento_blobs where path = ${objectPath}`;
  if (row?.data) {
    const bytes = row.data instanceof Uint8Array ? row.data : new Uint8Array(row.data);
    return { body: new Blob([bytes]).stream(), size: bytes.byteLength };
  }
  const file = Bun.file(resolveUnder(config.docDir, objectPath));
  if (!(await file.exists())) return null;
  return { body: file.stream(), size: file.size };
}
