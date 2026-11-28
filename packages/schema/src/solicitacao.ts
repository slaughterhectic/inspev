import { z } from "zod";
import { Id, Timestamp } from "./common";
import { VehiclePlate, VehicleChassis } from "./plate";
import { VehicleRegistration } from "./vehicle-registration";
import { isValidCpf, isValidCpfCnpj } from "./document";
import { ServiceType } from "./service-type";

/**
 * Online booking requests ("solicitações") sent from the public website by a
 * driver: the documents they uploaded, the data read from them (in the driver's
 * browser, then confirmed/corrected by the driver) and the slot they picked.
 * They land in a review inbox — never straight into `ordens_servico` — so
 * untrusted public input doesn't burn OS numbers or clutter the agenda.
 * Reception checks the originals and converts a request into an OS.
 */

export const SolicitacaoStatus = z.enum(["nova", "convertida", "recusada"]);
export type SolicitacaoStatus = z.infer<typeof SolicitacaoStatus>;

export const SOLICITACAO_STATUS_LABELS: Record<SolicitacaoStatus, string> = {
  nova: "Nova",
  convertida: "Convertida em OS",
  recusada: "Recusada",
};

/** The documents a driver can attach (mirrors the website's checklist). */
export const DocumentoTipo = z.enum([
  "crlv",
  "cnh",
  "certificado_anterior",
  "descontaminacao",
  "cronotacografo",
  "outro",
]);
export type DocumentoTipo = z.infer<typeof DocumentoTipo>;

export const DOCUMENTO_TIPO_LABELS: Record<DocumentoTipo, string> = {
  crlv: "CRLV / CRV / Nota fiscal",
  cnh: "CNH do condutor",
  certificado_anterior: "Último CIV / CIPP",
  descontaminacao: "Certificado de descontaminação",
  cronotacografo: "Certificado de cronotacógrafo",
  outro: "Outro documento",
};

export const DOCUMENTO_CONTENT_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"] as const;
export const MAX_DOCUMENTO_BYTES = 10 * 1024 * 1024;
export const MAX_DOCUMENTOS_POR_SOLICITACAO = 12;

export const SolicitacaoDocumento = z.object({
  id: Id,
  tipo: DocumentoTipo,
  nome: z.string(),
  contentType: z.string(),
  tamanho: z.coerce.number().int(),
  createdAt: Timestamp,
});
export type SolicitacaoDocumento = z.infer<typeof SolicitacaoDocumento>;

/** Data from the previous CIV/CIPP certificate (periodic/return inspections). */
export const CertificadoAnterior = z.object({
  numero: z.string().trim().max(40).nullable().optional(),
  emitidoEm: z.string().trim().max(20).nullable().optional(),
  validade: z.string().trim().max(20).nullable().optional(),
});
export type CertificadoAnterior = z.infer<typeof CertificadoAnterior>;

/**
 * Where each field's value came from: read from a document ("ocr") or typed
 * ("manual"). Lets reception see at a glance which values to double-check
 * against the originals. Keyed by field name.
 */
export const OrigemCampos = z.record(z.string().max(40), z.enum(["ocr", "manual"]));
export type OrigemCampos = z.infer<typeof OrigemCampos>;

export const Solicitacao = z.object({
  id: Id,
  /** Protocol number the driver receives. `bigint` column → coerced. */
  numero: z.coerce.number().int().positive(),
  status: SolicitacaoStatus,
  tipoServico: ServiceType,
  /** Names of the services the driver picked on the website (free text). */
  servicos: z.array(z.string()),
  agendadaPara: Timestamp,
  clienteNome: z.string(),
  clienteDocumento: z.string().nullable(),
  clienteTelefone: z.string(),
  clienteEmail: z.string().nullable(),
  motoristaNome: z.string().nullable(),
  motoristaCpf: z.string().nullable(),
  motoristaCnh: z.string().nullable(),
  motoristaCnhValidade: z.string().nullable(),
  veiculoPlaca: z.string().nullable(),
  veiculoChassi: z.string().nullable(),
  veiculoRegistro: VehicleRegistration,
  certificadoAnterior: CertificadoAnterior.nullable(),
  observacoes: z.string().nullable(),
  origem: OrigemCampos,
  documentos: z.array(SolicitacaoDocumento),
  ordemServicoId: Id.nullable(),
  ordemServicoNumero: z.coerce.number().int().nullable(),
  motivoRecusa: z.string().nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Solicitacao = z.infer<typeof Solicitacao>;

// ---- inputs ----

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional();

const digitsOnly = (s: string) => s.replace(/\D/g, "");

const OptionalCpfCnpj = optionalText(20)
  .transform((v) => (v ? digitsOnly(v) : null))
  .refine((v) => v == null || isValidCpfCnpj(v), "CPF ou CNPJ inválido");

const OptionalCpf = optionalText(20)
  .transform((v) => (v ? digitsOnly(v) : null))
  .refine((v) => v == null || isValidCpf(v), "CPF inválido");

const Telefone = z
  .string()
  .trim()
  .transform(digitsOnly)
  .pipe(z.string().regex(/^\d{10,13}$/, "Telefone inválido (informe DDD + número)"));

const BlankToNull = <T extends z.ZodTypeAny>(inner: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? null : v), inner.nullable().optional());

const SolicitacaoFields = z.object({
  tipoServico: ServiceType,
  servicos: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  clienteNome: z.string().trim().min(2, "Informe o nome").max(200),
  clienteDocumento: OptionalCpfCnpj,
  clienteTelefone: Telefone,
  clienteEmail: optionalText(200).refine((v) => v == null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "E-mail inválido"),
  motoristaNome: optionalText(200),
  motoristaCpf: OptionalCpf,
  motoristaCnh: optionalText(20),
  motoristaCnhValidade: optionalText(20),
  veiculoPlaca: BlankToNull(VehiclePlate),
  veiculoChassi: BlankToNull(VehicleChassis),
  veiculoRegistro: VehicleRegistration.default({}),
  certificadoAnterior: CertificadoAnterior.nullable().optional(),
  observacoes: optionalText(2000),
  origem: OrigemCampos.default({}),
});

function refineVehicle(v: { veiculoPlaca?: string | null; veiculoChassi?: string | null }, ctx: z.RefinementCtx) {
  if (!v.veiculoPlaca && !v.veiculoChassi) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Informe a placa ou o chassi do veículo", path: ["veiculoPlaca"] });
  }
}

/** What the public website sends. `website` is a honeypot: humans never fill it. */
export const NewSolicitacao = SolicitacaoFields.extend({
  agendadaPara: Timestamp,
  consentimento: z.literal(true, { errorMap: () => ({ message: "É preciso aceitar o uso dos dados" }) }),
  website: z.string().max(0).optional(),
}).superRefine(refineVehicle);
export type NewSolicitacao = z.infer<typeof NewSolicitacao>;

/** Reception corrects a request before converting it. */
export const UpdateSolicitacao = SolicitacaoFields.extend({
  agendadaPara: Timestamp,
}).superRefine(refineVehicle);
export type UpdateSolicitacao = z.infer<typeof UpdateSolicitacao>;

export const RecusarSolicitacao = z.object({
  motivo: z.string().trim().min(1, "Informe o motivo").max(500),
});
export type RecusarSolicitacao = z.infer<typeof RecusarSolicitacao>;

/** Returned to the driver after booking: protocol + a one-time upload token. */
export const SolicitacaoCriada = z.object({
  id: Id,
  numero: z.coerce.number().int(),
  agendadaPara: Timestamp,
  uploadToken: z.string(),
});
export type SolicitacaoCriada = z.infer<typeof SolicitacaoCriada>;

// ---- online agenda (slots offered on the website) ----

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

export const HorarioDia = z
  .object({ abre: HHMM, fecha: HHMM })
  .refine((h) => h.abre < h.fecha, "O horário de abertura deve ser antes do fechamento");
export type HorarioDia = z.infer<typeof HorarioDia>;

/**
 * Opening hours per weekday (0 = domingo … 6 = sábado; null = fechado), slot
 * length, how many vehicles fit in one slot, minimum notice, how far ahead
 * bookings open, and specific closed dates (holidays). Times are local to
 * Betim (America/Sao_Paulo, UTC−3, no DST).
 */
export const AgendaConfig = z.object({
  slotMinutos: z.number().int().min(15).max(240),
  capacidade: z.number().int().min(1).max(50),
  antecedenciaHoras: z.number().int().min(0).max(168),
  horizonteDias: z.number().int().min(1).max(120),
  horarios: z.array(HorarioDia.nullable()).length(7),
  fechados: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(200),
});
export type AgendaConfig = z.infer<typeof AgendaConfig>;

export const DEFAULT_AGENDA_CONFIG: AgendaConfig = {
  slotMinutos: 60,
  capacidade: 2,
  antecedenciaHoras: 2,
  horizonteDias: 30,
  horarios: [
    null,
    { abre: "08:00", fecha: "17:00" },
    { abre: "08:00", fecha: "17:00" },
    { abre: "08:00", fecha: "17:00" },
    { abre: "08:00", fecha: "17:00" },
    { abre: "08:00", fecha: "17:00" },
    { abre: "08:00", fecha: "12:00" },
  ],
  fechados: [],
};

export const AgendaSlot = z.object({
  inicio: Timestamp,
  livres: z.number().int().nonnegative(),
});
export type AgendaSlot = z.infer<typeof AgendaSlot>;

/** Betim's fixed UTC offset — Brazil abolished DST in 2019. */
export const AGENDA_UTC_OFFSET = "-03:00";

/**
 * All slot start times between `from` and `to` (inclusive dates, YYYY-MM-DD)
 * under `config`, ignoring occupancy. Pure, so the API and tests share it.
 */
export function generateSlots(config: AgendaConfig, from: string, to: string): Date[] {
  const out: Date[] = [];
  const closed = new Set(config.fechados);
  for (let d = new Date(`${from}T12:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.toISOString().slice(0, 10);
    const hours = config.horarios[d.getUTCDay()];
    if (!hours || closed.has(day)) continue;
    const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
    for (let m = toMin(hours.abre); m + config.slotMinutos <= toMin(hours.fecha); m += config.slotMinutos) {
      const hh = String(Math.floor(m / 60)).padStart(2, "0");
      const mm = String(m % 60).padStart(2, "0");
      out.push(new Date(`${day}T${hh}:${mm}:00${AGENDA_UTC_OFFSET}`));
    }
  }
  return out;
}

/**
 * Best-effort mapping from the website's catalogue to the OS service type.
 * Keyed by the website's service ids (see inspev-site src/data.js).
 */
export function serviceTypeForSiteService(siteId: string): ServiceType {
  if (siteId === "civ") return "civ";
  if (siteId.startsWith("cipp")) return "cipp";
  if (siteId.startsWith("csv")) return "csv";
  if (siteId.startsWith("mercosul")) return "mercosul";
  if (siteId === "dermg") return "antt";
  if (siteId === "escolar") return "escolar";
  if (siteId === "laudo-gerdau") return "cliente_especifico";
  return "outro";
}
