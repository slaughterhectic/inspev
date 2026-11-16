import { z } from "zod";
import { Id, Timestamp } from "./common";
import { isValidCpfCnpj } from "./document";
import { AnswerValue } from "./checklist";
import { OrdemServicoSummary } from "./ordem-servico";
import { ChecklistResponse } from "./response";

/**
 * The laudo is the technical inspection document generated from a service order.
 *
 * The inspection itself — both the A/R/NA judgements *and* the measured values
 * (sulco, para-choque, freio de serviço, …) — lives in the mobile
 * ChecklistResponse: measured items are `numerico` questions whose answers carry
 * the number and a derived verdict (see `checklist.ts`). The laudo recovers those
 * measurements by the question's stable `code`, so this record holds only what is
 * *not* captured in the field: the vehicle identity (bloco A, transcribed from the
 * CRLV on the web side), the environmental/time metadata, and the emission block
 * (bloco D). One laudo per OS (1:1), populated on the web side.
 */

// Numeric columns come back from Bun.SQL as strings (see OrdemServico.numero), so
// scalar measured/decimal columns are coerced.
const DecimalColumn = z.coerce.number();

/**
 * Horários das etapas da inspeção (FORM Seção 18) e demais marcações de tempo.
 * Livre por etapa (etapa→hora "HH:MM") para não amarrar a lista, que varia por form.
 */
export const LaudoHorarios = z.record(z.string(), z.string().max(20));
export type LaudoHorarios = z.infer<typeof LaudoHorarios>;

// ---- Optional CPF/CNPJ (proprietário), mesmo tratamento da OS ----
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

  // Bloco C — ambiente e horários (as medições vêm das respostas numéricas).
  ambienteTemperatura: DecimalColumn.nullable(),
  ambienteUmidade: DecimalColumn.nullable(),
  horarios: LaudoHorarios.default({}),

  // Bloco D — emissão.
  resultado: z.enum(["aprovado", "reprovado"]).nullable(),
  numeroCertificado: z.string().max(60).nullable(),
  dataEmissao: Timestamp.nullable(),
  dataValidade: Timestamp.nullable(),
  responsavelTecnicoId: Id.nullable(),

  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type OrdemServicoLaudo = z.infer<typeof OrdemServicoLaudo>;

// ---- Input shape (what the web client sends; everything but the OS link optional) ----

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
  resultado: z.enum(["aprovado", "reprovado"]).nullable().optional(),
  numeroCertificado: optionalText(60),
  dataEmissao: Timestamp.nullable().optional(),
  dataValidade: Timestamp.nullable().optional(),
  responsavelTecnicoId: Id.nullable().optional(),
});
export type UpsertOrdemServicoLaudo = z.infer<typeof UpsertOrdemServicoLaudo>;

// ---- Assembled laudo (what the generation endpoint returns, renderer-agnostic) ----

/**
 * A measured value recovered from the inspection for a printed laudo field: the
 * numeric answer resolved against its question's `code` and the form's catalog
 * (label/unit/decimals/limits) plus the number and its derived verdict. `value`
 * null = the OS's response has no answer for this metric yet.
 */
export const LaudoMeasurement = z.object({
  code: z.string(),
  label: z.string(),
  unit: z.string(),
  decimals: z.number().int(),
  min: z.number().nullable(),
  max: z.number().nullable(),
  value: z.number().nullable(),
  verdict: AnswerValue.nullable(),
  questionId: Id.nullable(),
  note: z.string().nullable(),
});
export type LaudoMeasurement = z.infer<typeof LaudoMeasurement>;

/**
 * The full laudo model for one service order, assembled server-side and
 * independent of how it's rendered (HTML/PDF/etc.): the OS, the stored laudo
 * row (blocos A/C/D), the linked inspection response (the A/R/NA grid), and the
 * measurements recovered by code.
 */
export const LaudoView = z.object({
  ordemServico: OrdemServicoSummary,
  laudo: OrdemServicoLaudo,
  response: ChecklistResponse.nullable(),
  measurements: z.array(LaudoMeasurement),
});
export type LaudoView = z.infer<typeof LaudoView>;
