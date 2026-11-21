import {
  deriveNumericVerdict,
  type AnswerValue,
  type ChecklistTemplate,
  type NumericQuestion,
  type Question,
} from "@inspev/schema";

export type PhotoDraft = { uri: string; mimeType: string };
// `value` is the A/R/NA verdict (null/undefined until answered, and always for
// texto_livre). For a numeric question it is *derived* from `numberText` against
// the limits; raw inputs stay text so partial entries remain editable. `photos`
// is keyed by the question's `photoSlots` index.
export type AnswerDraft = {
  value?: AnswerValue | null;
  numberText?: string;
  textValue?: string;
  note: string;
  photos: Record<number, PhotoDraft>;
};

export const emptyDraft = (): AnswerDraft => ({ note: "", photos: {} });

export function parseNum(t?: string): number | null {
  if (t == null || t.trim() === "") return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function numericVerdict(q: NumericQuestion, numberText?: string): AnswerValue | undefined {
  const n = parseNum(numberText);
  if (n == null) return undefined;
  return deriveNumericVerdict(n, q.min, q.max);
}

export function isAnswered(q: Question, a: AnswerDraft | undefined): boolean {
  if (!a) return false;
  if (q.kind === "texto_livre") return !!a.textValue?.trim();
  return !!a.value;
}

/** Required photo slots still empty (N/A items are exempt; table cells never require photos). */
export function missingPhotoCount(q: Question, a: AnswerDraft | undefined): number {
  if (q.groupKey || q.photoSlots.length === 0 || a?.value === "nao_se_aplica") return 0;
  const have = a?.photos ?? {};
  return q.photoSlots.filter((_, i) => !have[i]).length;
}

export function stageMissingPhotos(questions: Question[], answers: Record<string, AnswerDraft>): Question[] {
  return questions.filter((q) => missingPhotoCount(q, answers[q.id]) > 0);
}

export type StageGroup = { id: string | null; name: string; questions: Question[] };
export type StageStatus = "reprovado" | "atencao" | "aprovado" | "incompleto" | "vazio";

export function stageProgress(questions: Question[], answers: Record<string, AnswerDraft>) {
  const done = questions.filter((q) => isAnswered(q, answers[q.id])).length;
  return { done, total: questions.length };
}

export function stageStatus(questions: Question[], answers: Record<string, AnswerDraft>): StageStatus {
  const values = questions.filter((q) => q.kind !== "texto_livre").map((q) => answers[q.id]?.value);
  if (values.some((v) => v === "nao_conforme")) return "reprovado";
  const { done, total } = stageProgress(questions, answers);
  if (done === 0) return "vazio";
  if (done < total || stageMissingPhotos(questions, answers).length > 0) return "incompleto";
  if (values.some((v) => v === "atencao")) return "atencao";
  return "aprovado";
}

export const stageKey = (s: StageGroup, i: number): string => s.id ?? `idx-${i}`;

export function groupStages(template: ChecklistTemplate): StageGroup[] {
  if (!template.stages || template.stages.length === 0) {
    return [{ id: null, name: template.name, questions: template.questions }];
  }
  const ordered = [...template.stages].sort((a, b) => a.position - b.position);
  const groups: StageGroup[] = ordered.map((s) => ({
    id: s.id,
    name: s.name,
    questions: template.questions.filter((q) => q.stageId === s.id),
  }));
  const orphans = template.questions.filter((q) => !ordered.some((s) => s.id === q.stageId));
  if (orphans.length > 0) groups.push({ id: null, name: "Outras", questions: orphans });
  return groups.filter((g) => g.questions.length > 0);
}

export type QuestionTable = { key: string; rows: string[]; cols: string[]; cells: Map<string, Question> };

export function tablesForStage(questions: Question[]): QuestionTable[] {
  const groups = new Map<string, Question[]>();
  for (const q of questions) {
    if (!q.groupKey) continue;
    groups.set(q.groupKey, [...(groups.get(q.groupKey) ?? []), q]);
  }
  return [...groups.entries()].map(([key, qs]) => {
    const cells = new Map<string, Question>();
    for (const q of qs) cells.set(`${q.rowLabel ?? ""}|${q.columnLabel ?? ""}`, q);
    return {
      key,
      rows: [...new Set(qs.map((q) => q.rowLabel ?? ""))],
      cols: [...new Set(qs.map((q) => q.columnLabel ?? ""))],
      cells,
    };
  });
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** The printed form number when the template carries one, else "SS.II" by position. */
export function itemLabel(q: Question, stageIndex: number, itemIndex: number): string {
  return q.itemCode ?? `${pad2(stageIndex + 1)}.${pad2(itemIndex + 1)}`;
}

/** Strips a leading "05." from a stage name so the UI can render its own number. */
export function stageTitle(name: string): string {
  return name.replace(/^\d{1,2}\.?\s+/, "");
}

export const SHORT_LABEL: Record<AnswerValue, string> = {
  conforme: "A",
  atencao: "A*",
  nao_conforme: "R",
  nao_se_aplica: "NA",
};
