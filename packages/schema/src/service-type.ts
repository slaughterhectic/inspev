import { z } from "zod";

/**
 * Type of inspection service — each maps to a laudo/certificate issued under a
 * specific Inmetro/CONTRAN norm. Shared by service orders (which service was
 * requested) and checklist templates (which service a checklist is for), so it
 * lives in its own module to avoid a dependency between the two. Stored as stable
 * ASCII keys; PT-BR labels below keep the data presentation-independent.
 *   csv               — Segurança Veicular (Portaria 149 → CSV)
 *   civ               — Produto perigoso, veículo (Portaria 127 → CIV)
 *   cipp              — Produto perigoso, equipamento/tanque (Portaria 128 → CIPP)
 *   mercosul          — Inspeção Mercosul (Portaria 967)
 *   antt              — Vistoria ANTT/DER
 *   escolar           — Veículo escolar (NIT-DIOIS-019 Anexo L)
 *   prototipo         — Relatório de protótipo / unidade de série (ITL)
 *   cliente_especifico — Checklist de cliente (ex.: Gerdau, SUMOB)
 *   outro             — Demais serviços
 */
export const ServiceType = z.enum([
  "csv",
  "civ",
  "cipp",
  "mercosul",
  "antt",
  "escolar",
  "prototipo",
  "cliente_especifico",
  "outro",
]);
export type ServiceType = z.infer<typeof ServiceType>;

export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  csv: "CSV — Segurança Veicular",
  civ: "CIV — Produto Perigoso (veículo)",
  cipp: "CIPP — Produto Perigoso (tanque)",
  mercosul: "Mercosul",
  antt: "ANTT / DER",
  escolar: "Veículo Escolar",
  prototipo: "Protótipo / Unidade de Série",
  cliente_especifico: "Checklist de Cliente",
  outro: "Outro",
};

/** Certificate kind actually issued at the end of a regulated flow (brief §3). */
export const CertificateType = z.enum(["csv", "civ", "cipp"]);
export type CertificateType = z.infer<typeof CertificateType>;

export const CERTIFICATE_TYPE_LABELS: Record<CertificateType, string> = {
  csv: "CSV",
  civ: "CIV",
  cipp: "CIPP",
};
