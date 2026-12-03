import { z } from "zod";
import { Id, Timestamp } from "./common";
import { isValidCpfCnpj } from "./document";
import { AnswerValue, GroupLayout } from "./checklist";
import { OrdemServicoSummary } from "./ordem-servico";
import { ChecklistResponse } from "./response";
import { Certificate } from "./certificate";
import { Signature, SignatureDrawing } from "./signature";

/**
 * The laudo is the technical inspection document generated from a service
 * order — generalized across every form, not scoped to one (contrast with
 * `hallas`'s FORM-TEC-002.1-only laudo). It holds only what the checklist
 * doesn't already capture: the vehicle identity (bloco A, transcribed from the
 * CRLV on the web side) and the environmental/time metadata (bloco C). The
 * A/R/NA grid *and* every measured value (sulco, pressão, …) live in the
 * ChecklistResponse — `NumericQuestion` already carries its own unit/
 * decimals/min/max/code/instrumentCode, so there's no separate per-form
 * measurement catalog file to maintain; the laudo recovers measurements
 * straight from the response's numeric answers. Certificate issuance (CSV/
 * CIV/CIPP numbering, validity, PDF) is a separate `certificates` record, one
 * per OS per tipo, so a laudo isn't tied to a single certificate kind either.
 * One laudo per OS (1:1), populated on the web side.
 */

// Numeric columns come back from Bun.SQL as strings (see OrdemServico.numero), so
// scalar measured/decimal columns are coerced.
const DecimalColumn = z.coerce.number();

/** Horários das etapas da inspeção e demais marcações de tempo. Free-form per
 * stage ("etapa"→"HH:MM") so it isn't tied to any one form's stage list. */
export const LaudoHorarios = z.record(z.string(), z.string().max(20));
export type LaudoHorarios = z.infer<typeof LaudoHorarios>;

// ---- Optional CPF/CNPJ (proprietário), same treatment as the OS ----
const DocumentoInput = z
  .string()
  .trim()
  .transform((s) => s || null)
  .nullable()
  .optional()
  .refine((v) => v == null || isValidCpfCnpj(v), "CPF ou CNPJ inválido");

// ---- The stored laudo row ----

export const OrdemServicoLaudo = z.object({
  id: Id,
  ordemServicoId: Id,

  // Bloco A — identificação do veículo.
  proprietarioNome: z.string().max(200).nullable(),
  proprietarioDocumento: z.string().max(20).nullable(),
  chassi: z.string().max(40).nullable(),
  renavam: z.string().max(20).nullable(),
  marcaModelo: z.string().max(120).nullable(),
  anoFabricacao: z.number().int().nullable(),
  anoModelo: z.number().int().nullable(),
  cor: z.string().max(40).nullable(),
  especieTipo: z.string().max(80).nullable(),
  combustivel: z.string().max(40).nullable(),
  potenciaCilindrada: z.string().max(40).nullable(),
  numLugares: z.number().int().nullable(),
  carroceria: z.string().max(80).nullable(),
  qtdEixos: z.number().int().nullable(),
  qtdRodas: z.number().int().nullable(),
  taraKg: DecimalColumn.nullable(),
  pbtKg: DecimalColumn.nullable(),
  cmtKg: DecimalColumn.nullable(),

  // Bloco C — ambiente e horários.
  ambienteTemperatura: DecimalColumn.nullable(),
  ambienteUmidade: DecimalColumn.nullable(),
  horarios: LaudoHorarios.default({}),

  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type OrdemServicoLaudo = z.infer<typeof OrdemServicoLaudo>;

// ---- Input shape (what the web client sends; everything optional for progressive save) ----

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional();

export const UpsertOrdemServicoLaudo = z.object({
  proprietarioNome: optionalText(200),
  proprietarioDocumento: DocumentoInput,
  chassi: optionalText(40),
  renavam: optionalText(20),
  marcaModelo: optionalText(120),
  anoFabricacao: z.number().int().nullable().optional(),
  anoModelo: z.number().int().nullable().optional(),
  cor: optionalText(40),
  especieTipo: optionalText(80),
  combustivel: optionalText(40),
  potenciaCilindrada: optionalText(40),
  numLugares: z.number().int().nonnegative().nullable().optional(),
  carroceria: optionalText(80),
  qtdEixos: z.number().int().nonnegative().nullable().optional(),
  qtdRodas: z.number().int().nonnegative().nullable().optional(),
  taraKg: z.number().nonnegative().nullable().optional(),
  pbtKg: z.number().nonnegative().nullable().optional(),
  cmtKg: z.number().nonnegative().nullable().optional(),
  ambienteTemperatura: z.number().nullable().optional(),
  ambienteUmidade: z.number().nullable().optional(),
  horarios: LaudoHorarios.optional(),
});
export type UpsertOrdemServicoLaudo = z.infer<typeof UpsertOrdemServicoLaudo>;

// ---- Assembled laudo (what the generation endpoint returns, renderer-agnostic) ----

/**
 * A measured value recovered from the inspection for a printed laudo field:
 * read straight off the template's `NumericQuestion` plus the response's
 * answer, not a separate hardcoded catalog. `value` null = the response has no
 * answer for this question yet.
 */
export const LaudoMeasurement = z.object({
  questionId: Id,
  code: z.string().nullable(),
  label: z.string(),
  unit: z.string(),
  decimals: z.number().int(),
  min: z.number().nullable(),
  max: z.number().nullable(),
  instrumentCode: z.string().nullable(),
  groupKey: z.string().nullable(),
  rowLabel: z.string().nullable(),
  columnLabel: z.string().nullable(),
  /** How the measurement's group is drawn; optional so stored snapshots parse. */
  groupLayout: GroupLayout.nullable().optional().default(null),
  value: z.number().nullable(),
  verdict: AnswerValue.nullable(),
  note: z.string().nullable(),
});
export type LaudoMeasurement = z.infer<typeof LaudoMeasurement>;

/**
 * The full laudo model for one service order, assembled server-side and
 * independent of how it's rendered (HTML preview/PDF): the OS, the stored
 * laudo row (blocos A/C), the linked inspection response (the full A/R/NA/
 * texto_livre grid), the measurements recovered from it, and any certificate
 * already issued against this OS.
 */
export const LaudoView = z.object({
  ordemServico: OrdemServicoSummary,
  laudo: OrdemServicoLaudo,
  response: ChecklistResponse.nullable(),
  measurements: z.array(LaudoMeasurement),
  certificates: z.array(Certificate),
  /** Signatures printed on the laudo: the inspector's (from the response) and the RT's (signed on the web). */
  signatures: z
    .object({ inspector: Signature.nullable(), rt: Signature.nullable() })
    .default({ inspector: null, rt: null }),
});
export type LaudoView = z.infer<typeof LaudoView>;

/** The technical lead signs the laudo on the web; signer identity comes from the session. */
export const SignLaudo = SignatureDrawing;
export type SignLaudo = z.infer<typeof SignLaudo>;
