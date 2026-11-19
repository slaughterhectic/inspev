import { z } from "zod";
import { Id, Timestamp } from "./common";

/**
 * A non-conformity (RNC): one failed/attention item worth tracking as its own
 * record with evidence and a disposition, not just a `nao_conforme` answer
 * buried in a response — maps to the "Quality module" the regulation brief
 * says should be reused rather than built twice (brief §9).
 *   aberta              — logged, not yet actioned
 *   corrigida           — fixed, no re-inspection needed
 *   reinspecao_agendada — a follow-up OS was opened for the 30-day return window
 */
export const NonConformityStatus = z.enum(["aberta", "corrigida", "reinspecao_agendada"]);
export type NonConformityStatus = z.infer<typeof NonConformityStatus>;

export const NonConformity = z.object({
  id: Id,
  ordemServicoId: Id,
  questionId: Id.nullable(),
  descricao: z.string().min(1).max(2000),
  evidenciaPhotoPath: z.string().max(1024).nullable(),
  disposicao: z.string().max(2000).nullable(),
  status: NonConformityStatus,
  /** The follow-up OS opened for re-inspection, once one exists. */
  reinspecaoOrdemServicoId: Id.nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type NonConformity = z.infer<typeof NonConformity>;

export const NonConformitySummary = NonConformity.extend({
  ordemServicoNumero: z.coerce.number().int().positive(),
  veiculoPlaca: z.string().nullable(),
  veiculoChassi: z.string().nullable(),
});
export type NonConformitySummary = z.infer<typeof NonConformitySummary>;

export const NewNonConformity = z.object({
  ordemServicoId: Id,
  questionId: Id.nullable().optional(),
  descricao: z.string().trim().min(1, "Descreva a não conformidade").max(2000),
  evidenciaPhotoPath: z.string().max(1024).nullable().optional(),
});
export type NewNonConformity = z.infer<typeof NewNonConformity>;

export const UpdateNonConformity = z.object({
  disposicao: z.string().trim().max(2000).nullable().optional(),
  status: NonConformityStatus.optional(),
  reinspecaoOrdemServicoId: Id.nullable().optional(),
});
export type UpdateNonConformity = z.infer<typeof UpdateNonConformity>;
