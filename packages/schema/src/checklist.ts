import { z } from "zod";
import { Id, Timestamp } from "./common";
import { ServiceType } from "./service-type";

/**
 * The possible answers to an inspection question, per Inmetro practice. The
 * first three form a severity scale (ok → warning → fail); `nao_se_aplica` is
 * off that scale — it marks an item as irrelevant to this inspection and so is
 * excluded from approval and conformity counts.
 * Stored as stable ASCII keys; PT-BR labels live in the UI layer so the data is
 * presentation-independent.
 */
export const AnswerValue = z.enum(["conforme", "atencao", "nao_conforme", "nao_se_aplica"]);
export type AnswerValue = z.infer<typeof AnswerValue>;

export const ANSWER_LABELS: Record<AnswerValue, string> = {
  conforme: "Aprovado",
  atencao: "Atenção",
  nao_conforme: "Reprovado",
  nao_se_aplica: "Não se Aplica",
};

/**
 * How a question is answered.
 *   conformidade — the classic A/R/NA judgement.
 *   numerico     — a measured value with a unit (sulco em mm, pressão em bar, …)
 *                  whose verdict is *derived* from configured min/max limits
 *                  (see `deriveNumericVerdict`) and optionally traceable to the
 *                  instrument that produced it (brief §5).
 *   texto_livre  — free text where the form asks for a description rather than
 *                  a judgement or a number (e.g. "grupos de produto aprovados").
 * Numeric answers still land in the same A/R/NA `value` (the derived verdict)
 * so dashboards and rollups treat conformity and numeric items uniformly.
 */
export const QuestionKind = z.enum(["conformidade", "numerico", "texto_livre"]);
export type QuestionKind = z.infer<typeof QuestionKind>;

/**
 * How a `groupKey` group is drawn.
 *   tabela     — rows × columns grid (tyres per axle, compartments, …).
 *   quadrantes — one circle per row, split into four quadrants (the columns),
 *                like the tank-head thickness diagrams of RTQ 6i / CIPP
 *                reports ("Grade de inspeção"): each quadrant takes a reading.
 * Every cell of a group carries the same layout; null = `tabela`.
 */
export const GroupLayout = z.enum(["tabela", "quadrantes"]);
export type GroupLayout = z.infer<typeof GroupLayout>;

/** The four quadrants of a `quadrantes` circle, in reading order (as on the paper sketch). */
export const QUADRANTES = ["Superior esquerdo", "Superior direito", "Inferior esquerdo", "Inferior direito"] as const;

/** The layout a group's cells declare (first one set wins; default tabela). */
export function groupLayoutOf(cells: Iterable<{ groupLayout?: GroupLayout | null }>): GroupLayout {
  for (const c of cells) if (c.groupLayout) return c.groupLayout;
  return "tabela";
}

/** Smallest reading among filled cells, e.g. "Espessura mínima encontrada". */
export function minReading(values: Iterable<number | null | undefined>): number | null {
  let min: number | null = null;
  for (const v of values) if (v != null && Number.isFinite(v) && (min == null || v < min)) min = v;
  return min;
}

// Min/max limits and the measured value are read back from Bun.SQL; a
// `double precision` column returns a JS number, but coerce defensively so the
// schema also accepts a stringified numeric.
const LimitColumn = z.coerce.number().nullable();

const QuestionBase = z.object({
  id: Id,
  templateId: Id,
  /**
   * Which stage (etapa) this question belongs to. Nullable for tolerance with
   * pre-stages data; the migration backfills every existing question into a stage.
   */
  stageId: Id.nullable(),
  /** Display order within the template, 0-based, monotonic across stages. */
  position: z.number().int().nonnegative(),
  text: z.string().min(1).max(500),
  /**
   * Named photo shots this item requires before it can be answered (e.g.
   * `["Visão geral", "Detalhe do dano"]`). Empty = no photo required. Replaces
   * a plain boolean so a single item can demand more than one angle, matching
   * the regulation's fixed photo sets (brief §5).
   */
  photoSlots: z.array(z.string().min(1).max(80)).max(8),
  /**
   * Table-pivot metadata: questions sharing the same `groupKey` render as one
   * table (rows × columns) in the mobile/web fill screen, the review screen and
   * the PDF, instead of a flat list — e.g. every `pneu.sulco` question across
   * axles and sides. `null` = not part of a group (rendered as a normal item).
   */
  groupKey: z.string().max(80).nullable(),
  /** Row label within the group's table (e.g. "Eixo 1", "Compartimento 2"). */
  rowLabel: z.string().max(60).nullable(),
  /** Column label within the group's table (e.g. "Esquerdo", "Direito"). */
  columnLabel: z.string().max(60).nullable(),
  /**
   * The item number printed on the source form (e.g. "02.12", "09.07.03.01").
   * Forms skip and nest numbers, so it's stored rather than derived; null =
   * number by position. Optional on read so pre-1.1 cached templates parse.
   */
  itemCode: z.string().max(20).nullable().optional().default(null),
  /** How this cell's group is drawn; see `GroupLayout`. Optional so pre-1.7 caches parse. */
  groupLayout: GroupLayout.nullable().optional().default(null),
});

/** A classic Aprovado/Reprovado/Não se aplica question. */
export const ConformidadeQuestion = QuestionBase.extend({
  kind: z.literal("conformidade"),
});
export type ConformidadeQuestion = z.infer<typeof ConformidadeQuestion>;

/**
 * A measured-value question. `code` is a stable key (e.g. `sulco.eixo1.esq_ext`)
 * the laudo layout references to recover this measurement into a printed field;
 * `min`/`max` (either may be null) bound the approval range. `instrumentCode`
 * names the asset (e.g. `PI039`) used to take the measurement, if any.
 */
export const NumericQuestion = QuestionBase.extend({
  kind: z.literal("numerico"),
  /** Unit of measure shown next to the value (mm, bar, %, kg, …). */
  unit: z.string().min(1).max(20),
  /** How many decimal places the value carries. */
  decimals: z.number().int().min(0).max(6),
  /** Approval bounds; a value outside [min, max] is Reprovado. Null = unbounded. */
  min: LimitColumn,
  max: LimitColumn,
  /** Stable key linking this measurement to a laudo field. Null = not mapped. */
  code: z.string().max(80).nullable(),
  /** Instrument asset code used to take the measurement. Null = not traced. */
  instrumentCode: z.string().max(40).nullable(),
});
export type NumericQuestion = z.infer<typeof NumericQuestion>;

/** A free-text question (description, product groups, observations, …). */
export const TextoLivreQuestion = QuestionBase.extend({
  kind: z.literal("texto_livre"),
});
export type TextoLivreQuestion = z.infer<typeof TextoLivreQuestion>;

/** A single question inside a checklist template. */
export const Question = z.discriminatedUnion("kind", [
  ConformidadeQuestion,
  NumericQuestion,
  TextoLivreQuestion,
]);
export type Question = z.infer<typeof Question>;

/**
 * The approval verdict of a measured value, derived from the question's limits.
 * Outside [min, max] → `nao_conforme`; otherwise `conforme`. With no limits the
 * measurement is merely recorded (always `conforme`). `nao_se_aplica` is decided
 * by the operator (item irrelevant) and handled before calling this.
 */
export function deriveNumericVerdict(
  value: number,
  min: number | null,
  max: number | null,
): Extract<AnswerValue, "conforme" | "nao_conforme"> {
  if (min != null && value < min) return "nao_conforme";
  if (max != null && value > max) return "nao_conforme";
  return "conforme";
}

/**
 * Human label for a numeric question's accepted range. With both bounds it reads
 * "min a max"; with only one it uses the ≥ / ≤ sign (an open range on the other
 * side). Returns null when the metric is unbounded (nothing to show).
 */
export function formatLimitRange(
  min: number | null,
  max: number | null,
  unit: string,
): string | null {
  if (min == null && max == null) return null;
  const u = unit ? ` ${unit}` : "";
  if (min != null && max != null) return `${min} a ${max}${u}`;
  if (min != null) return `≥ ${min}${u}`;
  return `≤ ${max}${u}`;
}

/**
 * A stage (etapa): a named group of questions within a template. Stages are the
 * default authoring unit — a checklist is filled out one stage at a time. Kept
 * as metadata alongside the flat `questions` array (each question carries its
 * `stageId`) so older clients that ignore stages still render the full list.
 */
export const ChecklistStage = z.object({
  id: Id,
  templateId: Id,
  /** Display order of the stage within the template, 0-based. */
  position: z.number().int().nonnegative(),
  name: z.string().min(1).max(200),
});
export type ChecklistStage = z.infer<typeof ChecklistStage>;

/** A checklist template: the customizable definition operators fill out. */
export const ChecklistTemplate = z.object({
  id: Id,
  name: z.string().min(1).max(200),
  description: z.string().max(2000).nullable(),
  /**
   * Which inspection service this checklist is for. A service maps to several
   * checklists (by vehicle category/situation), so this is a tag the OS form
   * filters by — not a 1:1 link. `null` = generic (offered for any service).
   */
  serviceType: ServiceType.nullable(),
  /** Source document this template reproduces, e.g. "FORM-TEC-001 rev. 08". Free text, optional. */
  sourceForm: z.string().max(120).nullable(),
  isActive: z.boolean(),
  /**
   * Template content version, bumped on each edit. Stored on every response so
   * the dashboard always knows which version of the questions was answered.
   */
  version: z.number().int().positive(),
  createdAt: Timestamp,
  updatedAt: Timestamp,
  /** Stages ordered by `position`. Questions link to a stage via `stageId`. */
  stages: z.array(ChecklistStage),
  questions: z.array(Question),
});
export type ChecklistTemplate = z.infer<typeof ChecklistTemplate>;

/** Row shape returned by the list endpoint: a template with its question count instead of the questions/stages. */
export const ChecklistTemplateSummary = ChecklistTemplate.omit({ stages: true, questions: true }).extend({
  questionCount: z.number().int().nonnegative(),
});
export type ChecklistTemplateSummary = z.infer<typeof ChecklistTemplateSummary>;

// ---- Input shapes (what the web client sends when authoring) ----

const NewQuestionBase = z.object({
  /**
   * The existing question's id when editing. Sent back by the editor so an edit
   * updates the question in place: its id stays stable, and answers given on a
   * phone (offline, against the previous version) still resolve. Absent = new.
   */
  id: Id.optional(),
  text: z.string().min(1, "Informe o texto da pergunta").max(500, "Texto muito longo"),
  photoSlots: z.array(z.string().trim().min(1).max(80)).max(8).optional().default([]),
  groupKey: z
    .string()
    .trim()
    .max(80)
    .transform((s) => s || null)
    .nullable()
    .optional()
    .default(null),
  rowLabel: z
    .string()
    .trim()
    .max(60)
    .transform((s) => s || null)
    .nullable()
    .optional()
    .default(null),
  columnLabel: z
    .string()
    .trim()
    .max(60)
    .transform((s) => s || null)
    .nullable()
    .optional()
    .default(null),
  itemCode: z
    .string()
    .trim()
    .max(20)
    .transform((s) => s || null)
    .nullable()
    .optional()
    .default(null),
  groupLayout: GroupLayout.nullable().optional().default(null),
});

export const NewConformidadeQuestion = NewQuestionBase.extend({
  kind: z.literal("conformidade"),
});

export const NewNumericQuestion = NewQuestionBase.extend({
  kind: z.literal("numerico"),
  unit: z.string().trim().min(1, "Informe a unidade").max(20, "Unidade muito longa"),
  decimals: z.number().int().min(0).max(6),
  min: z.number().nullable().optional().default(null),
  max: z.number().nullable().optional().default(null),
  code: z
    .string()
    .trim()
    .max(80, "Código muito longo")
    .transform((s) => s || null)
    .nullable()
    .optional()
    .default(null),
  instrumentCode: z
    .string()
    .trim()
    .max(40, "Código muito longo")
    .transform((s) => s || null)
    .nullable()
    .optional()
    .default(null),
});

export const NewTextoLivreQuestion = NewQuestionBase.extend({
  kind: z.literal("texto_livre"),
});

export const NewQuestion = z
  .discriminatedUnion("kind", [NewConformidadeQuestion, NewNumericQuestion, NewTextoLivreQuestion])
  // A limit range must be coherent — reject min > max so authoring can't produce
  // a question that reprova every measurement. Applied on the union (not the
  // member) so the members stay plain objects the discriminator accepts.
  .superRefine((q, ctx) => {
    if (q.kind === "numerico" && q.min != null && q.max != null && q.min > q.max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "O mínimo não pode ser maior que o máximo",
        path: ["min"],
      });
    }
  });
export type NewQuestion = z.infer<typeof NewQuestion>;

/** A stage the author submits: a name plus its (at least one) questions. */
export const NewStage = z.object({
  /** Existing stage id when editing (kept stable, like question ids). */
  id: Id.optional(),
  name: z.string().min(1, "Informe o nome da etapa").max(200, "Nome muito longo"),
  questions: z.array(NewQuestion).min(1, "Cada etapa precisa de ao menos uma pergunta"),
});
export type NewStage = z.infer<typeof NewStage>;

export const NewChecklistTemplate = z.object({
  name: z.string().min(1, "Informe um nome para o checklist").max(200, "Nome muito longo"),
  description: z.string().max(2000).nullable().optional(),
  serviceType: ServiceType.nullable().optional(),
  sourceForm: z
    .string()
    .trim()
    .max(120)
    .transform((s) => s || null)
    .nullable()
    .optional()
    .default(null),
  isActive: z.boolean().optional(),
  stages: z.array(NewStage).min(1, "Adicione ao menos uma etapa"),
});
export type NewChecklistTemplate = z.infer<typeof NewChecklistTemplate>;

/**
 * Editing a template sends the whole stage/question set, same shape as creation.
 * Items carrying an `id` are updated in place; items without one are new; items
 * missing from the body are retired (soft-deleted, never hard-deleted, so answers
 * filled against the previous version still resolve). The DB trigger bumps the
 * template's content `version` on save.
 */
export const UpdateChecklistTemplate = NewChecklistTemplate;
export type UpdateChecklistTemplate = NewChecklistTemplate;

/**
 * Authoring helper (web-only, not persisted as-is): generates one row per axle
 * or compartment for a `groupKey` table instead of hand-adding each question.
 * The admin builder expands this into plain `NewNumericQuestion`/
 * `NewConformidadeQuestion` entries before submitting the template.
 */
export const GroupGeneratorInput = z.object({
  groupKey: z.string().trim().min(1).max(80),
  rowLabels: z.array(z.string().trim().min(1).max(60)).min(1).max(20),
  columnLabels: z.array(z.string().trim().min(1).max(60)).min(1).max(8),
  textTemplate: z.string().min(1).max(200),
  kind: z.enum(["conformidade", "numerico"]),
  unit: z.string().max(20).optional(),
  decimals: z.number().int().min(0).max(6).optional(),
  min: z.number().nullable().optional(),
  max: z.number().nullable().optional(),
  codeTemplate: z.string().max(100).optional(),
  layout: GroupLayout.optional(),
});
export type GroupGeneratorInput = z.infer<typeof GroupGeneratorInput>;

/**
 * Expands a `GroupGeneratorInput` into the flat `NewQuestion`s it represents —
 * one per row×column — so authoring a 4-axle or N-compartment table is one
 * form, not 20 rows of manual clicking. `textTemplate`/`codeTemplate` may
 * reference `{row}` and `{col}` (e.g. `"Sulco — {row} {col}"`,
 * `"pneu.sulco.{row}.{col}"`); placeholders are replaced per cell.
 */
export function expandGroupGenerator(input: GroupGeneratorInput): NewQuestion[] {
  const fill = (template: string, row: string, col: string) =>
    template.replaceAll("{row}", row).replaceAll("{col}", col);

  const out: NewQuestion[] = [];
  for (const row of input.rowLabels) {
    for (const col of input.columnLabels) {
      const base = {
        text: fill(input.textTemplate, row, col),
        photoSlots: [],
        groupKey: input.groupKey,
        rowLabel: row,
        columnLabel: col,
        itemCode: null,
        groupLayout: input.layout && input.layout !== "tabela" ? input.layout : null,
      };
      if (input.kind === "numerico") {
        out.push({
          ...base,
          kind: "numerico",
          unit: input.unit ?? "",
          decimals: input.decimals ?? 1,
          min: input.min ?? null,
          max: input.max ?? null,
          code: input.codeTemplate ? fill(input.codeTemplate, row, col) : null,
          instrumentCode: null,
        });
      } else {
        out.push({ ...base, kind: "conformidade" });
      }
    }
  }
  return out;
}

/**
 * One entry of the built-in template library: a regulatory form transcribed
 * into a ready-to-import checklist. `imported` = a template with the same
 * `sourceForm` already exists, so the UI can show it as installed.
 */
export const ChecklistLibraryEntry = z.object({
  key: z.string(),
  family: z.string(),
  name: z.string(),
  sourceForm: z.string(),
  serviceType: ServiceType,
  description: z.string(),
  stageCount: z.number().int().nonnegative(),
  questionCount: z.number().int().nonnegative(),
  numericCount: z.number().int().nonnegative(),
  imported: z.boolean(),
});
export type ChecklistLibraryEntry = z.infer<typeof ChecklistLibraryEntry>;
