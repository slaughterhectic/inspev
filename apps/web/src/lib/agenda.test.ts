import { test, expect } from "bun:test";
import { planMove } from "./agenda";

const A = "00000000-0000-0000-0000-0000000000aa";
const B = "00000000-0000-0000-0000-0000000000bb";
const base = { agendadaPara: new Date(2026, 10, 21, 14, 30), inspetorId: A, checklistTemplateId: "tpl" };

test("moving to another day keeps the time of day", () => {
  const p = planMove(base, `${A}|2026-11-25`);
  expect(p).toEqual({ kind: "move", agendadaPara: new Date(2026, 10, 25, 14, 30) });
});

test("moving to another inspector's row reassigns", () => {
  const p = planMove(base, `${B}|2026-11-21`);
  expect(p).toEqual({ kind: "move", agendadaPara: new Date(2026, 10, 21, 14, 30), inspetorId: B });
});

test("dropping on the same cell does nothing", () => {
  expect(planMove(base, `${A}|2026-11-21`)).toEqual({ kind: "noop" });
});

test("an unscheduled order lands at 09:00", () => {
  const p = planMove({ ...base, agendadaPara: null }, `${A}|2026-11-24`);
  expect(p).toEqual({ kind: "move", agendadaPara: new Date(2026, 10, 24, 9, 0) });
});

test("can't unassign by dropping on the 'sem inspetor' row", () => {
  expect(planMove(base, "none|2026-11-24")).toEqual({ kind: "error", reason: "cantUnassign" });
});

test("reassigning needs a checklist", () => {
  expect(planMove({ ...base, checklistTemplateId: null }, `${B}|2026-11-21`)).toEqual({ kind: "error", reason: "needsChecklist" });
});

test("unassigned order can be scheduled in the 'sem inspetor' row", () => {
  const p = planMove({ ...base, inspetorId: null }, "none|2026-11-22");
  expect(p).toEqual({ kind: "move", agendadaPara: new Date(2026, 10, 22, 14, 30) });
});
