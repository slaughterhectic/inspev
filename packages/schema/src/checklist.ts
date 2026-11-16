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
 * How a question is answered. `conformidade` is the classic A/R/NA judgement;
 * `numerico` captures a measured value with a unit (e.g. sulco em mm, pressão em
 * bar) whose approval verdict is *derived* from configured min/max limits — see
 * `deriveNumericVerdict`. Numeric answers still land in the same A/R/NA `value`
 * (the derived verdict) so dashboards and rollups treat both kinds uniformly.
 */
export const QuestionKind = z.enum(["conformidade", "numerico"]);
export type QuestionKind = z.infer<typeof QuestionKind>;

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
  /** Customizable flag: when true the operator must attach a photo to answer. */
  photoRequired: z.boolean(),
});

/** A classic Aprovado/Reprovado/Não se aplica question. */
export const ConformidadeQuestion = QuestionBase.extend({
  kind: z.literal("conformidade"),
});
export type ConformidadeQuestion = z.infer<typeof ConformidadeQuestion>;

/**
 * A measured-value question. `code` is a stable key (e.g. `sulco.eixo1.esq_ext`)
 * the laudo layout references to recover this measurement into a printed field;
 * `min`/`max` (either may be null) bound the approval range.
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
});
export type NumericQuestion = z.infer<typeof NumericQuestion>;

/** A single question inside a checklist template. */
export const Question = z.discriminatedUnion("kind", [ConformidadeQuestion, NumericQuestion]);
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
  text: z.string().min(1, "Informe o texto da pergunta").max(500, "Texto muito longo"),
  photoRequired: z.boolean().default(false),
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
});

export const NewQuestion = z
  .discriminatedUnion("kind", [NewConformidadeQuestion, NewNumericQuestion])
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
  name: z.string().min(1, "Informe o nome da etapa").max(200, "Nome muito longo"),
  questions: z.array(NewQuestion).min(1, "Cada etapa precisa de ao menos uma pergunta"),
});
export type NewStage = z.infer<typeof NewStage>;

export const NewChecklistTemplate = z.object({
  name: z.string().min(1, "Informe um nome para o checklist").max(200, "Nome muito longo"),
  description: z.string().max(2000).nullable().optional(),
  serviceType: ServiceType.nullable().optional(),
  isActive: z.boolean().optional(),
  stages: z.array(NewStage).min(1, "Adicione ao menos uma etapa"),
});
export type NewChecklistTemplate = z.infer<typeof NewChecklistTemplate>;

/**
 * Editing a template replaces its whole stage/question set (neither has stable
 * client identity in the authoring UI), so the update body has the same shape
 * as creation. The DB trigger bumps the template's content `version` on save.
 */
export const UpdateChecklistTemplate = NewChecklistTemplate;
export type UpdateChecklistTemplate = NewChecklistTemplate;
