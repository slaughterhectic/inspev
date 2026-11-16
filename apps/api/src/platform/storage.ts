import { join, normalize, sep } from "node:path";
import type { BunFile } from "bun";
import { config } from "./config";

/**
 * Inspection photos are stored as plain files under `config.photoDir`, keyed by
 * a server-derived object path (`<responseId>/<questionId>.<ext>`). Bun reads
 * and writes them natively — no object-storage service or SDK involved.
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

/**
 * Resolve an object path to an absolute file path, refusing anything that would
 * escape the photo directory — defence in depth even though paths are
 * server-generated, not client-supplied.
 */
function resolveObjectPath(objectPath: string): string {
  const full = normalize(join(config.photoDir, objectPath));
  if (full !== config.photoDir && !full.startsWith(config.photoDir + sep)) {
    throw new Error(`Refusing photo path outside the photo directory: ${objectPath}`);
  }
  return full;
}

export async function savePhoto(objectPath: string, data: ArrayBuffer): Promise<void> {
  await Bun.write(resolveObjectPath(objectPath), data);
}

export function readPhoto(objectPath: string): BunFile {
  return Bun.file(resolveObjectPath(objectPath));
}
