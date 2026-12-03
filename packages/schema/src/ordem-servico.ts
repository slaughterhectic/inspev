import { z } from "zod";
import { VehicleRegistration } from "./vehicle-registration";
import { Id, Timestamp } from "./common";
import { VehiclePlate, VehicleChassis } from "./plate";
import { isValidCpfCnpj } from "./document";
import { ServiceType } from "./service-type";

/** Inspection modality — first time, recurring or a free return within the window. */
export const InspectionKind = z.enum(["inicial", "periodica", "retorno", "complementar"]);
export type InspectionKind = z.infer<typeof InspectionKind>;

export const INSPECTION_KIND_LABELS: Record<InspectionKind, string> = {
  inicial: "Inicial",
  periodica: "Periódica",
  retorno: "Retorno",
  complementar: "Complementar",
};

/**
 * Lifecycle of a service order:
 *   rascunho    — incomplete: some client data/documentation is still pending, so
 *                 it can't yet be assigned to an inspector (see `canAssignOrdem`)
 *   aberta      — complete, ready to assign
 *   atribuida   — assigned to an inspector (shows up on their device/queue)
 *   em_inspecao — inspection under way
 *   reprovada   — failed; client has 30 days to return at no new OS/charge
 *   aprovada    — passed, pending document emission
 *   emitida     — certificate/laudo issued
 *   entregue    — delivered to the client
 *   cancelada   — cancelled
 */
export const OrdemServicoStatus = z.enum([
  "rascunho",
  "aberta",
  "atribuida",
  "em_inspecao",
  "reprovada",
  "aprovada",
  "emitida",
  "entregue",
  "cancelada",
]);
export type OrdemServicoStatus = z.infer<typeof OrdemServicoStatus>;

export const OS_STATUS_LABELS: Record<OrdemServicoStatus, string> = {
  rascunho: "Rascunho",
  aberta: "Aberta",
  atribuida: "Atribuída",
  em_inspecao: "Em inspeção",
  reprovada: "Reprovada",
  aprovada: "Aprovada",
  emitida: "Emitida",
  entregue: "Entregue",
  cancelada: "Cancelada",
};

/** The statuses an assigned inspector sees on their device/queue (work to be done). */
export const OS_INSPECTOR_STATUSES = ["atribuida", "em_inspecao"] as const;

/**
 * A service order: the entry point opened by a reception/front-desk user that
 * ties a client and vehicle to an inspection service, then flows through
 * assignment, inspection and emission. The inspection itself (the filled
 * checklist) is a separate response; `checklistTemplateId` records which
 * checklist the inspector should fill.
 */
/**
 * How urgent an order is. The back office sets it; the inspector's queue puts
 * higher priorities first among the orders not explicitly arranged.
 */
export const Prioridade = z.enum(["baixa", "normal", "alta", "urgente"]);
export type Prioridade = z.infer<typeof Prioridade>;
export const PRIORIDADES = Prioridade.options;
export const PRIORIDADE_LABELS: Record<Prioridade, string> = {
  baixa: "Baixa",
  normal: "Normal",
  alta: "Alta",
  urgente: "Urgente",
};
const PRIORIDADE_RANK: Record<Prioridade, number> = { urgente: 0, alta: 1, normal: 2, baixa: 3 };

export const OrdemServico = z.object({
  id: Id,
  /**
   * Human-friendly sequential number, assigned by the database. Coerced because
   * the column is a `bigint`, which Bun.SQL hands back as a string.
   */
  numero: z.coerce.number().int().positive(),
  status: OrdemServicoStatus,
  tipoServico: ServiceType,
  modalidade: InspectionKind.nullable(),
  clienteNome: z.string().min(1).max(200),
  clienteDocumento: z.string().max(20).nullable(),
  clienteContato: z.string().max(200).nullable(),
  veiculoPlaca: z.string().max(16).nullable(),
  /** Alternate vehicle identifier when there is no plate (e.g. a new truck). */
  veiculoChassi: z.string().max(24).nullable(),
  veiculoDescricao: z.string().max(200).nullable(),
  /** Assigned inspector, set on assignment or on a work-order-QR claim. */
  inspetorId: Id.nullable(),
  /** Which checklist template the inspector should fill for this service. */
  checklistTemplateId: Id.nullable(),
  agendadaPara: Timestamp.nullable(),
  observacoes: z.string().max(2000).nullable(),
  /** Optional on read so pre-1.8 cached orders parse. */
  prioridade: Prioridade.optional().default("normal"),
  /**
   * Place in the assigned inspector's queue, as arranged on the board (1 = do
   * first). Null = not arranged: sorted after the arranged ones by priority
   * and time. Cleared when the order moves to another inspector.
   */
  filaPosicao: z.number().int().positive().nullable().optional().default(null),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type OrdemServico = z.infer<typeof OrdemServico>;

type QueueSortable = {
  filaPosicao?: number | null;
  prioridade?: Prioridade;
  agendadaPara: Date | string | null;
  numero: number;
};
const whenMs = (d: Date | string | null) => (d ? new Date(d).getTime() : Number.POSITIVE_INFINITY);

/**
 * The inspector's working order — one rule for server, web and phone: the
 * arranged position first; then, for unarranged orders, priority (urgente
 * first), scheduled time, and OS number.
 */
export function compareFila(a: QueueSortable, b: QueueSortable): number {
  const pa = a.filaPosicao ?? Number.POSITIVE_INFINITY;
  const pb = b.filaPosicao ?? Number.POSITIVE_INFINITY;
  if (pa !== pb) return pa - pb;
  const ra = PRIORIDADE_RANK[a.prioridade ?? "normal"];
  const rb = PRIORIDADE_RANK[b.prioridade ?? "normal"];
  if (ra !== rb) return ra - rb;
  return whenMs(a.agendadaPara) - whenMs(b.agendadaPara) || a.numero - b.numero;
}

/** List-row shape: denormalizes the assigned inspector and checklist names. */
export const OrdemServicoSummary = OrdemServico.extend({
  inspetorNome: z.string().nullable(),
  checklistNome: z.string().nullable(),
  /** Current content version of the chosen checklist, so a phone can tell its cached copy is stale. */
  checklistVersion: z.number().int().nullable().optional(),
});
export type OrdemServicoSummary = z.infer<typeof OrdemServicoSummary>;

// ---- Input shape (what the web client sends when opening/editing an OS) ----

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable()
    .optional();

/** Optional CPF/CNPJ — accepts blank, otherwise must pass the check digits. */
const ClienteDocumentoInput = z
  .string()
  .trim()
  .transform((s) => s || null)
  .nullable()
  .optional()
  .refine((v) => v == null || isValidCpfCnpj(v), "CPF ou CNPJ inválido");

const OrdemServicoInputBase = z.object({
  tipoServico: ServiceType,
  modalidade: InspectionKind.nullable().optional(),
  clienteNome: z.string().trim().min(1, "Informe o nome do cliente").max(200, "Nome muito longo"),
  clienteDocumento: ClienteDocumentoInput,
  clienteContato: optionalText(200),
  veiculoPlaca: VehiclePlate.nullable().optional(),
  veiculoChassi: VehicleChassis.nullable().optional(),
  veiculoDescricao: optionalText(200),
  inspetorId: Id.nullable().optional(),
  checklistTemplateId: Id.nullable().optional(),
  agendadaPara: Timestamp.nullable().optional(),
  observacoes: optionalText(2000),
  prioridade: Prioridade.optional(),
  /** CRLV data typed by reception; stored on the OS's laudo, not the OS row. */
  veiculoRegistro: VehicleRegistration.optional(),
});

/**
 * Completeness invariants shared by create and update. A vehicle is *always*
 * required (plate or chassis), since it feeds the inspector's read-only fields.
 * The client document (CPF/CNPJ) is only demanded once the OS leaves `rascunho`
 * — a rascunho is exactly the "documentação pendente" case (see status doc).
 */
function refineOrdemCompleteness(
  os: { veiculoPlaca?: string | null; veiculoChassi?: string | null; clienteDocumento?: string | null; status?: OrdemServicoStatus },
  ctx: z.RefinementCtx,
): void {
  if (!os.veiculoPlaca && !os.veiculoChassi) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Informe a placa ou o chassi do veículo",
      path: ["veiculoPlaca"],
    });
  }
  if (os.status !== "rascunho" && !os.clienteDocumento) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Informe o CPF/CNPJ do cliente (ou salve como rascunho)",
      path: ["clienteDocumento"],
    });
  }
}

/**
 * Opening an OS: reception chooses `aberta` (complete) or `rascunho` (still
 * waiting on client documentation). Assignment fields (inspetor/checklist) are
 * set later, so they stay optional here.
 */
export const NewOrdemServico = OrdemServicoInputBase.extend({
  status: z.enum(["rascunho", "aberta"]).default("aberta"),
}).superRefine(refineOrdemCompleteness);
export type NewOrdemServico = z.infer<typeof NewOrdemServico>;

/** Editing an OS opens the full status set, so the back office can advance it. */
export const UpdateOrdemServico = OrdemServicoInputBase.extend({
  status: OrdemServicoStatus.optional(),
}).superRefine(refineOrdemCompleteness);
export type UpdateOrdemServico = z.infer<typeof UpdateOrdemServico>;

/**
 * The one-shot "atribuir" action: hand an OS to an inspector with the checklist
 * to fill. Both required — assignment is meaningless without them. The service
 * flips the OS to `atribuida`, which is what surfaces it on the inspector's
 * queue (mobile sync or web inspector-mode poll).
 */
/** Board: set an order's priority. */
export const SetPrioridade = z.object({ prioridade: Prioridade });
export type SetPrioridade = z.infer<typeof SetPrioridade>;

/**
 * Board: the full arranged order of one inspector's queue, first to last. Ids
 * not in that inspector's active queue are rejected; active ones left out
 * keep no position (they follow, by priority).
 */
export const ArrangeFila = z.object({
  inspetorId: Id,
  ordemIds: z.array(Id).min(1).max(200),
});
export type ArrangeFila = z.infer<typeof ArrangeFila>;

export const AssignOrdemServico = z.object({
  inspetorId: Id,
  checklistTemplateId: Id,
});
export type AssignOrdemServico = z.infer<typeof AssignOrdemServico>;

/**
 * The work-order-QR claim: an inspector scans the OS's QR. If the OS is already
 * `aberta` with a checklist chosen but nobody assigned yet, this claims it to
 * the scanning inspector in one step (the fast path from the plan's "Path A").
 */
export const ClaimOrdemServico = z.object({
  inspetorId: Id,
});
export type ClaimOrdemServico = z.infer<typeof ClaimOrdemServico>;

/** Whether an OS carries everything needed to be handed to an inspector. */
export function canAssignOrdem(os: {
  status: OrdemServicoStatus;
  inspetorId: string | null;
  checklistTemplateId: string | null;
  veiculoPlaca: string | null;
  veiculoChassi: string | null;
}): boolean {
  return (
    os.status !== "rascunho" &&
    os.status !== "cancelada" &&
    Boolean(os.inspetorId) &&
    Boolean(os.checklistTemplateId) &&
    Boolean(os.veiculoPlaca || os.veiculoChassi)
  );
}
