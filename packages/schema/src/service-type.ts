import { z } from "zod";

/**
 * Type of inspection service — each maps to a laudo the OIA emits under a
 * specific Inmetro/CONTRAN norm. Shared by service orders (which service was
 * requested) and checklist templates (which service a checklist is for), so it
 * lives in its own module to avoid a dependency between the two. Stored as stable
 * ASCII keys; PT-BR labels below keep the data presentation-independent.
 *   csv      — Segurança Veicular (Portaria 149 → CSV)
 *   civ      — Produto perigoso, veículo (Portaria 127 → CIV)
 *   cipp     — Produto perigoso, equipamento/tanque (Portaria 128 → CIPP)
 *   mercosul — Inspeção Mercosul (Portaria 967)
 *   antt     — Vistoria ANTT/DER
 *   escolar  — Veículo escolar (NIT-DIOIS-019 Anexo L)
 *   outro    — Demais serviços / cliente específico
 */
export const ServiceType = z.enum(["csv", "civ", "cipp", "mercosul", "antt", "escolar", "outro"]);
export type ServiceType = z.infer<typeof ServiceType>;

export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  csv: "CSV — Segurança Veicular",
  civ: "CIV — Produto Perigoso (veículo)",
  cipp: "CIPP — Produto Perigoso (tanque)",
  mercosul: "Mercosul",
  antt: "ANTT / DER",
  escolar: "Veículo Escolar",
  outro: "Outro",
};
