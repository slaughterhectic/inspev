import { z } from "zod";
import { Id, Timestamp } from "./common";
import { CertificateType } from "./service-type";

/**
 * CSV/CIV/CIPP are numbered paper stock in the real process; blank and
 * cancelled numbers are tracked, never reused (brief §5: "kept in numeric
 * sequence, including blank and cancelled"). `numero` is sequential **per
 * `tipo`** (a CSV sequence is independent of a CIV sequence), assigned by the
 * database like `ordens_servico.numero`.
 */
export const CertificateStatus = z.enum(["ativo", "cancelado"]);
export type CertificateStatus = z.infer<typeof CertificateStatus>;

export const Certificate = z.object({
  id: Id,
  ordemServicoId: Id,
  tipo: CertificateType,
  numero: z.coerce.number().int().positive(),
  status: CertificateStatus,
  emitidoEm: Timestamp.nullable(),
  validoAte: Timestamp.nullable(),
  pdfPath: z.string().max(1024).nullable(),
  responsavelTecnicoId: Id.nullable(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Certificate = z.infer<typeof Certificate>;

export const CertificateSummary = Certificate.extend({
  ordemServicoNumero: z.coerce.number().int().positive(),
  veiculoPlaca: z.string().nullable(),
  veiculoChassi: z.string().nullable(),
  responsavelTecnicoNome: z.string().nullable(),
});
export type CertificateSummary = z.infer<typeof CertificateSummary>;

/** Issuing a certificate for an approved OS. The PDF is generated server-side. */
export const IssueCertificate = z.object({
  ordemServicoId: Id,
  tipo: CertificateType,
  validoAte: Timestamp.nullable().optional(),
  responsavelTecnicoId: Id.nullable().optional(),
});
export type IssueCertificate = z.infer<typeof IssueCertificate>;

/** Cancelling a certificate keeps its number reserved (never reused), just marked. */
export const CancelCertificate = z.object({
  motivo: z.string().trim().min(1, "Informe o motivo do cancelamento").max(500),
});
export type CancelCertificate = z.infer<typeof CancelCertificate>;
