import { join, normalize, sep } from "node:path";
import type { BunFile } from "bun";
import { config } from "./config";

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

export async function saveDocumento(objectPath: string, data: ArrayBuffer): Promise<void> {
  await Bun.write(resolveUnder(config.docDir, objectPath), data);
}

export function readDocumento(objectPath: string): BunFile {
  return Bun.file(resolveUnder(config.docDir, objectPath));
}
