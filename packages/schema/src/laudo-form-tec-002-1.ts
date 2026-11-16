/**
 * Canonical measurement catalog for FORM-TEC-002.1 (Inspeção Técnica de Veículos
 * Leves, INSPEV rev. 00). Each entry is the stable `code` a numeric checklist
 * question carries so the laudo can recover the printed number into its field,
 * plus the unit/decimals and the approval limits taken from the form's norm.
 *
 * Codes are semantic (what is measured), not form-scoped, so the same metric can
 * be reused by other forms in the CSV family. Limits are the ones the doc states
 * explicitly; where the norm's threshold isn't a single fixed bound the limit is
 * left null (the number is recorded, no automatic verdict).
 */
export type MeasurementSpec = {
  code: string;
  label: string;
  unit: string;
  decimals: number;
  min: number | null;
  max: number | null;
};

export const FORM_TEC_002_1_MEASUREMENTS = [
  // Iluminação (Seção 04) — intensidade luminosa máxima 1 lux (EIME PI066).
  { code: "iluminacao.intensidade", label: "Intensidade luminosa do farol", unit: "lux", decimals: 2, min: null, max: 1 },

  // Freios (Seção 05) — desequilíbrio ≤20%, estacionamento ≥18% (PI039).
  { code: "freio.deseq_dianteiro", label: "Desequilíbrio de frenagem — eixo dianteiro", unit: "%", decimals: 0, min: null, max: 20 },
  { code: "freio.deseq_traseiro", label: "Desequilíbrio de frenagem — eixo traseiro", unit: "%", decimals: 0, min: null, max: 20 },
  { code: "freio.eficiencia_total", label: "Eficiência total de frenagem", unit: "%", decimals: 0, min: null, max: null },
  { code: "freio.estacionamento", label: "Eficiência do freio de estacionamento", unit: "%", decimals: 0, min: 18, max: null },

  // Direção (Seção 06) — alinhamento ≤ ±7 m/km (PI063).
  { code: "direcao.alinhamento", label: "Alinhamento da direção", unit: "m/km", decimals: 1, min: -7, max: 7 },

  // Eixos e suspensão (Seção 07) — desequilíbrio ≤15%, eficiência ≥15%/roda (PI004).
  { code: "suspensao.deseq", label: "Desequilíbrio da suspensão", unit: "%", decimals: 0, min: null, max: 15 },
  { code: "suspensao.eficiencia_roda", label: "Eficiência individual por roda", unit: "%", decimals: 0, min: 15, max: null },

  // Pneus (Seção 13) — profundidade do sulco por eixo, legal ≥ 1,6 mm (PI060).
  { code: "pneu.eixo1.esq", label: "Sulco — 1º eixo esquerdo", unit: "mm", decimals: 1, min: 1.6, max: null },
  { code: "pneu.eixo1.dir", label: "Sulco — 1º eixo direito", unit: "mm", decimals: 1, min: 1.6, max: null },
  { code: "pneu.eixo2.esq", label: "Sulco — 2º eixo esquerdo", unit: "mm", decimals: 1, min: 1.6, max: null },
  { code: "pneu.eixo2.dir", label: "Sulco — 2º eixo direito", unit: "mm", decimals: 1, min: 1.6, max: null },
  { code: "pneu.estepe", label: "Sulco — estepe", unit: "mm", decimals: 1, min: 1.6, max: null },

  // Ensaios de ruído e emissões (Seção 10) — capturados como número, sem bound fixo aqui.
  { code: "emissao.ruido", label: "Nível de ruído", unit: "dB(A)", decimals: 1, min: null, max: null },
  { code: "emissao.opacidade", label: "Opacidade (diesel)", unit: "1/m", decimals: 2, min: null, max: null },
] as const satisfies readonly MeasurementSpec[];

/** Lookup a measurement spec by its code. */
export const MEASUREMENT_BY_CODE: Record<string, MeasurementSpec> = Object.fromEntries(
  FORM_TEC_002_1_MEASUREMENTS.map((m) => [m.code, m]),
);
