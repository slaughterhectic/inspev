import { z } from "zod";
import { Id, Timestamp } from "./common";

/**
 * Audit trail of a service order: every meaningful step, who did it and when —
 * created, scheduled, assigned/claimed, inspected, laudo edited, signed by the
 * RT, certificate issued. Append-only (never edited), so it answers "who did
 * what" for accreditation audits (NIT-DIOIS-019 traceability).
 */
export const OsEventAction = z.enum([
  "criada",
  "editada",
  "agendada",
  "reagendada",
  "prioridade_alterada",
  "fila_reordenada",
  "atribuida",
  "reatribuida",
  "desatribuida",
  "assumida",
  "inspecao_iniciada",
  "inspecao_enviada",
  "laudo_editado",
  "assinada_rt",
  "assinatura_rt_removida",
  "certificado_emitido",
  "certificado_cancelado",
]);
export type OsEventAction = z.infer<typeof OsEventAction>;

export const OS_EVENT_LABELS: Record<OsEventAction, string> = {
  criada: "OS criada",
  editada: "OS editada",
  agendada: "Inspeção agendada",
  reagendada: "Inspeção reagendada",
  prioridade_alterada: "Prioridade alterada",
  fila_reordenada: "Ordem na fila do inspetor alterada",
  atribuida: "Atribuída ao inspetor",
  reatribuida: "Reatribuída a outro inspetor",
  desatribuida: "Retirada do inspetor (voltou para a fila)",
  assumida: "Assumida pelo inspetor (QR)",
  inspecao_iniciada: "Inspeção iniciada no aparelho",
  inspecao_enviada: "Inspeção enviada",
  laudo_editado: "Dados do laudo editados",
  assinada_rt: "Laudo assinado pelo Responsável Técnico",
  assinatura_rt_removida: "Assinatura do RT removida",
  certificado_emitido: "Certificado emitido",
  certificado_cancelado: "Certificado cancelado",
};

/** Who acted: a back-office web user, an inspector (device or web inspector mode), or the system. */
export const OsEventActorType = z.enum(["usuario", "inspetor", "sistema"]);
export type OsEventActorType = z.infer<typeof OsEventActorType>;

export const OsEvent = z.object({
  id: Id,
  ordemServicoId: Id,
  at: Timestamp,
  action: OsEventAction,
  actorType: OsEventActorType,
  actorName: z.string(),
  /** Action-specific facts (old/new inspector, scheduled time, result, certificate nº…). */
  details: z.record(z.string(), z.unknown()).default({}),
});
export type OsEvent = z.infer<typeof OsEvent>;

/** Calendar drag-and-drop: move an OS to a new date/time and optionally another inspector. */
export const RescheduleOrdem = z.object({
  agendadaPara: Timestamp.nullable(),
  inspetorId: Id.optional(),
});
export type RescheduleOrdem = z.infer<typeof RescheduleOrdem>;

/** A device registering its Expo push token (delivered via FCM on Android). */
export const RegisterPushToken = z.object({
  token: z.string().min(10).max(300),
  platform: z.enum(["android", "ios"]).default("android"),
});
export type RegisterPushToken = z.infer<typeof RegisterPushToken>;
