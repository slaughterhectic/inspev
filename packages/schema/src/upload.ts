import { z } from "zod";

/**
 * Result of uploading an inspection photo. The binary is PUT directly to the
 * photo endpoint; the server stores it and returns the object path the client
 * records on the corresponding answer/slot.
 */
export const PhotoUploadResult = z.object({
  photoPath: z.string(),
});
export type PhotoUploadResult = z.infer<typeof PhotoUploadResult>;
