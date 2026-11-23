import { test, expect } from "bun:test";
import type { ChecklistTemplate, Question } from "@inspev/schema";
import { describeMerge, mergeDraftWithTemplate, type AnswerDraft } from "./model";

const T = "00000000-0000-0000-0000-0000000000t1";
const S = "00000000-0000-0000-0000-0000000000s1";
const q = (id: string, extra: Partial<Question> = {}): Question =>
  ({
    id,
    templateId: T,
    stageId: S,
    position: 0,
    text: id,
    photoSlots: [],
    groupKey: null,
    rowLabel: null,
    columnLabel: null,
    itemCode: null,
    kind: "conformidade",
    ...extra,
  }) as Question;
const tmpl = (version: number, questions: Question[]): ChecklistTemplate =>
  ({
    id: T,
    name: "x",
    description: null,
    serviceType: null,
    sourceForm: null,
    isActive: true,
    version,
    createdAt: new Date(),
    updatedAt: new Date(),
    stages: [{ id: S, templateId: T, position: 0, name: "Etapa" }],
    questions,
  }) as ChecklistTemplate;
const ans = (patch: Partial<AnswerDraft>): AnswerDraft => ({ note: "", photos: {}, ...patch });

test("keeps unchanged answers, adds new items unanswered, drops removed ones", () => {
  const prev = tmpl(1, [q("a"), q("b")]);
  const next = tmpl(2, [q("a"), q("c")]);
  const { answers, summary } = mergeDraftWithTemplate(prev, next, {
    a: ans({ value: "conforme" }),
    b: ans({ value: "nao_conforme" }),
  });
  expect(answers.a?.value).toBe("conforme");
  expect(answers.c).toEqual({ note: "", photos: {} });
  expect(answers.b).toBeUndefined();
  expect(summary).toEqual({ added: 1, removed: 1, reset: 0 });
  expect(describeMerge(summary)).toBe("1 item novo · 1 resposta removida");
});

test("a question whose type changed is reset", () => {
  const prev = tmpl(1, [q("a")]);
  const next = tmpl(2, [q("a", { kind: "texto_livre" } as Partial<Question>)]);
  const { answers, summary } = mergeDraftWithTemplate(prev, next, { a: ans({ value: "conforme" }) });
  expect(answers.a).toEqual({ note: "", photos: {} });
  expect(summary.reset).toBe(1);
});

test("photos survive only for slots with the same label", () => {
  const photo = { uri: "file:///p.jpg", mimeType: "image/jpeg" };
  const prev = tmpl(1, [q("a", { photoSlots: ["Frente", "Traseira"] })]);
  const next = tmpl(2, [q("a", { photoSlots: ["Frente", "Lateral"] })]);
  const { answers } = mergeDraftWithTemplate(prev, next, { a: ans({ value: "conforme", photos: { 0: photo, 1: photo } }) });
  expect(Object.keys(answers.a!.photos)).toEqual(["0"]);
});

test("numeric verdict is re-derived against new limits", () => {
  const num = (max: number) =>
    q("n", { kind: "numerico", unit: "mm", decimals: 0, min: null, max, code: null, instrumentCode: null } as Partial<Question>);
  const { answers } = mergeDraftWithTemplate(tmpl(1, [num(10)]), tmpl(2, [num(5)]), {
    n: ans({ value: "conforme", numberText: "8" }),
  });
  expect(answers.n?.value).toBe("nao_conforme");
});
