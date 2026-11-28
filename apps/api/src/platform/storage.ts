import { join, normalize, sep } from "node:path";
import type { BunFile } from "bun";
import { config } from "./config";
import { db } from "./db";

/**
 * Object paths are server-derived: inspection photos are
 * `<responseId>/<questionId>/<slot>.<ext>`, booking documents
 * `<solicitacaoId>/<docId>.<ext>`. Generated laudo PDFs are a disk cache.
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

export async function savePdf(objectPath: string, data: Uint8Array | ArrayBuffer): Promise<void> {
  await Bun.write(resolveUnder(config.pdfDir, objectPath), data);
}

export function readPdf(objectPath: string): BunFile {
  return Bun.file(resolveUnder(config.pdfDir, objectPath));
}

/**
 * Inspection photos and booking documents. Render's free-plan disk is wiped on
 * every restart, so in production they live in Supabase: a private Storage
 * bucket when SUPABASE_SERVICE_ROLE_KEY is set, otherwise the `documento_blobs`
 * table in the same Postgres (no extra secret). Local dev keeps plain files.
 * Reads fall back Supabase Storage → Postgres → disk, so nothing saved under an
 * earlier setup is lost.
 */
export type StoredObject = { body: ReadableStream<Uint8Array>; size: number | null; contentType: string | null };
/** @deprecated name kept for the documents module */
export type StoredDocumento = StoredObject;

const sb = config.supabase;
const sbObjectUrl = (key: string) =>
  `${sb.url}/storage/v1/object/${encodeURIComponent(sb.bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
// Legacy service_role keys are JWTs and go in both headers; the newer
// "sb_secret_…" keys must only be sent as `apikey`.
const sbHeaders = (): Record<string, string> =>
  sb.serviceKey.startsWith("sb_secret_")
    ? { apikey: sb.serviceKey }
    : { Authorization: `Bearer ${sb.serviceKey}`, apikey: sb.serviceKey };

export const objectStorageKind = (): "supabase" | "db" | "disk" =>
  sb.url && sb.serviceKey ? "supabase" : config.docStorage === "db" ? "db" : "disk";
export const documentoStorageKind = objectStorageKind;

/** Creates the private bucket on boot if it doesn't exist yet (idempotent). */
export async function ensureDocumentoStorage(fetchImpl: typeof fetch = fetch): Promise<void> {
  if (objectStorageKind() !== "supabase") return;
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

/** `key` is the object's name in Supabase/Postgres; `diskDir`+`path` its local file. */
type Loc = { key: string; diskDir: string; path: string };
const docLoc = (path: string): Loc => ({ key: path, diskDir: config.docDir, path });
const photoLoc = (path: string): Loc => ({ key: `fotos/${path}`, diskDir: config.photoDir, path });

async function putObject(loc: Loc, data: ArrayBuffer, contentType: string, fetchImpl: typeof fetch): Promise<void> {
  const kind = objectStorageKind();
  if (kind === "disk") {
    await Bun.write(resolveUnder(loc.diskDir, loc.path), data);
    return;
  }
  if (kind === "db") {
    await db()`
      insert into documento_blobs (path, content_type, data)
      values (${loc.key}, ${contentType}, ${new Uint8Array(data)})
      on conflict (path) do update set data = excluded.data, content_type = excluded.content_type`;
    return;
  }
  const res = await fetchImpl(sbObjectUrl(loc.key), {
    method: "POST",
    headers: { ...sbHeaders(), "Content-Type": contentType, "x-upsert": "true", "Cache-Control": "private, max-age=3600" },
    body: data,
  });
  if (!res.ok) throw new Error(`Supabase Storage upload failed (${res.status} ${await res.text()})`);
}

async function getObject(loc: Loc, fetchImpl: typeof fetch): Promise<StoredObject | null> {
  if (objectStorageKind() === "supabase") {
    const res = await fetchImpl(sbObjectUrl(loc.key), { headers: sbHeaders() });
    if (res.ok && res.body) {
      const len = Number(res.headers.get("content-length"));
      return { body: res.body, size: Number.isFinite(len) && len > 0 ? len : null, contentType: res.headers.get("content-type") };
    }
    if (res.status !== 400 && res.status !== 404) throw new Error(`Supabase Storage download failed (${res.status})`);
  }
  if (objectStorageKind() !== "disk") {
    const [row] = await db()`select data, content_type as "contentType" from documento_blobs where path = ${loc.key}`;
    if (row?.data) {
      const bytes = row.data instanceof Uint8Array ? row.data : new Uint8Array(row.data);
      return { body: new Blob([bytes]).stream(), size: bytes.byteLength, contentType: row.contentType ?? null };
    }
  }
  const file = Bun.file(resolveUnder(loc.diskDir, loc.path));
  if (!(await file.exists())) return null;
  return { body: file.stream(), size: file.size, contentType: file.type || null };
}

export const saveDocumento = (path: string, data: ArrayBuffer, contentType: string, fetchImpl: typeof fetch = fetch) =>
  putObject(docLoc(path), data, contentType, fetchImpl);
export const readDocumento = (path: string, fetchImpl: typeof fetch = fetch) => getObject(docLoc(path), fetchImpl);

export const savePhoto = (path: string, data: ArrayBuffer, contentType: string, fetchImpl: typeof fetch = fetch) =>
  putObject(photoLoc(path), data, contentType, fetchImpl);
export const readPhoto = (path: string, fetchImpl: typeof fetch = fetch) => getObject(photoLoc(path), fetchImpl);

/** Whole photo as bytes (for embedding in the laudo PDF). */
export async function readPhotoBytes(path: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const obj = await readPhoto(path);
  if (!obj) return null;
  const bytes = new Uint8Array(await new Response(obj.body).arrayBuffer());
  const ext = path.split(".").pop()?.toLowerCase();
  const fallback = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return { bytes, contentType: obj.contentType?.startsWith("image/") ? obj.contentType : fallback };
}
