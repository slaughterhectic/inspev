import { z } from "zod";
import { Timestamp } from "./common";

/**
 * A handwritten signature, either drawn on screen (finger on the phone,
 * mouse/pen on the web) and stored as SVG path data in its own
 * `width`×`height` box, or uploaded once as an image (a scanned/photographed
 * signature, kept as a PNG/JPEG data URI). Together with the signer's identity
 * and time it is an "assinatura eletrônica simples" (Lei 14.063/2020) — not an
 * ICP-Brasil qualified signature.
 */
const SignatureFields = z.object({
  /** SVG path data, e.g. "M10 20 L12 22 …" (drawn signatures). */
  path: z.string().min(3).max(150_000).optional(),
  /** `data:image/png;base64,…` (uploaded or canvas-captured signatures). */
  image: z
    .string()
    .max(600_000, "Imagem da assinatura muito grande (máx. ~400 KB)")
    .regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/, "Envie a assinatura em PNG ou JPEG")
    .optional(),
  width: z.number().positive().max(4000),
  height: z.number().positive().max(4000),
});
const hasInk = (s: { path?: string; image?: string }) => Boolean(s.path || s.image);
const INK_MESSAGE = { message: "Assinatura vazia", path: ["path"] };

export const SignatureDrawing = SignatureFields.refine(hasInk, INK_MESSAGE);
export type SignatureDrawing = z.infer<typeof SignatureDrawing>;

/** A stored signature: the drawing plus who signed and when (resolved server-side). */
export const Signature = SignatureFields.extend({
  signerName: z.string().max(200),
  signerRole: z.string().max(80),
  signedAt: Timestamp,
}).refine(hasInk, INK_MESSAGE);
export type Signature = z.infer<typeof Signature>;

/** What the inspector's device sends with a response: drawing + when it was drawn. */
export const NewInspectorSignature = SignatureFields.extend({ signedAt: Timestamp }).refine(hasInk, INK_MESSAGE);
export type NewInspectorSignature = z.infer<typeof NewInspectorSignature>;
