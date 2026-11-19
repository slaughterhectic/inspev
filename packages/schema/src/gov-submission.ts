import { z } from "zod";
import { Id, Timestamp } from "./common";

/**
 * Stub for the ANTT/SISCSV government hand-off (brief §5, §8). CIV/CIPP data is
 * supposed to reach ANTT by webservice in real time, and the CSV is issued
 * inside SENATRAN's own SISCSV — neither webservice spec nor credentials are
 * confirmed yet, so every submission defaults to `manual` (an operator marks it
 * done once they've submitted it through the authority's own portal). Swapping
 * in a real API call later changes only how a submission's status advances, not
 * the OS/certificate flow around it.
 */
export const GovAuthority = z.enum(["antt", "siscsv"]);
export type GovAuthority = z.infer<typeof GovAuthority>;

export const GovSubmissionMode = z.enum(["api", "manual"]);
export type GovSubmissionMode = z.infer<typeof GovSubmissionMode>;

export const GovSubmissionStatus = z.enum(["pendente", "enviado", "confirmado", "erro"]);
export type GovSubmissionStatus = z.infer<typeof GovSubmissionStatus>;

export const GovSubmission = z.object({
  id: Id,
  ordemServicoId: Id,
  authority: GovAuthority,
  mode: GovSubmissionMode,
  status: GovSubmissionStatus,
  protocolo: z.string().max(100).nullable(),
  attempts: z.number().int().nonnegative(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type GovSubmission = z.infer<typeof GovSubmission>;

export const NewGovSubmission = z.object({
  ordemServicoId: Id,
  authority: GovAuthority,
  mode: GovSubmissionMode.optional().default("manual"),
});
export type NewGovSubmission = z.infer<typeof NewGovSubmission>;

export const UpdateGovSubmission = z.object({
  status: GovSubmissionStatus.optional(),
  protocolo: z
    .string()
    .trim()
    .max(100)
    .transform((s) => s || null)
    .nullable()
    .optional(),
});
export type UpdateGovSubmission = z.infer<typeof UpdateGovSubmission>;
