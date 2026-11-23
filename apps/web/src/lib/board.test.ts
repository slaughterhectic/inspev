import { test, expect } from "bun:test";
import { planAssign, QUEUE } from "./board";

const A = "00000000-0000-0000-0000-0000000000aa";
const B = "00000000-0000-0000-0000-0000000000bb";

test("queue → inspector assigns", () => {
  expect(planAssign({ status: "aberta", inspetorId: null, checklistTemplateId: "t" }, A)).toEqual({ kind: "assign", inspetorId: A, needsChecklist: false });
});
test("assigning without a checklist asks for one", () => {
  expect(planAssign({ status: "aberta", inspetorId: null, checklistTemplateId: null }, A)).toEqual({ kind: "assign", inspetorId: A, needsChecklist: true });
});
test("inspector → inspector reassigns", () => {
  expect(planAssign({ status: "atribuida", inspetorId: A, checklistTemplateId: "t" }, B)).toEqual({ kind: "assign", inspetorId: B, needsChecklist: false });
});
test("inspector → queue unassigns", () => {
  expect(planAssign({ status: "atribuida", inspetorId: A, checklistTemplateId: "t" }, QUEUE)).toEqual({ kind: "unassign" });
});
test("same lane is a no-op", () => {
  expect(planAssign({ status: "atribuida", inspetorId: A, checklistTemplateId: "t" }, A)).toEqual({ kind: "noop" });
  expect(planAssign({ status: "aberta", inspetorId: null, checklistTemplateId: "t" }, QUEUE)).toEqual({ kind: "noop" });
});
test("in-progress, draft and finished orders can't move", () => {
  expect(planAssign({ status: "em_inspecao", inspetorId: A, checklistTemplateId: "t" }, QUEUE)).toEqual({ kind: "error", reason: "started" });
  expect(planAssign({ status: "rascunho", inspetorId: null, checklistTemplateId: "t" }, A)).toEqual({ kind: "error", reason: "draft" });
  expect(planAssign({ status: "aprovada", inspetorId: A, checklistTemplateId: "t" }, B)).toEqual({ kind: "error", reason: "finished" });
});

test("an order being inspected can move to another inspector, flagged as started", () => {
  expect(planAssign({ status: "em_inspecao", inspetorId: A, checklistTemplateId: "t" }, B)).toEqual({ kind: "assign", inspetorId: B, needsChecklist: false, started: true });
});
