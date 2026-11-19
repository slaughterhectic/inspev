import { z } from "zod";
import { Id, Timestamp } from "./common";

/**
 * Instrument registry — so a `NumericQuestion.instrumentCode` (e.g. `PI039`) has
 * something to look up/display rather than being a bare string. Satisfies "every
 * measured value traceable to the instrument used" (brief §5) at MVP depth; a
 * calibration-due-date field is easy to add later without reshaping this table.
 */
export const Instrument = z.object({
  id: Id,
  codigo: z.string().min(1).max(40),
  nome: z.string().min(1).max(200),
  tipo: z.string().max(80).nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Instrument = z.infer<typeof Instrument>;

export const NewInstrument = z.object({
  codigo: z.string().trim().min(1, "Informe o código do instrumento").max(40),
  nome: z.string().trim().min(1, "Informe o nome do instrumento").max(200),
  tipo: z
    .string()
    .trim()
    .max(80)
    .transform((s) => s || null)
    .nullable()
    .optional()
    .default(null),
});
export type NewInstrument = z.infer<typeof NewInstrument>;

export const UpdateInstrument = NewInstrument;
export type UpdateInstrument = z.infer<typeof UpdateInstrument>;
