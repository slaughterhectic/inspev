import { test, expect } from "bun:test";
import { NewChecklistTemplate } from "@inspev/schema";
import { LIBRARY } from "./index";

// Every built-in regulatory form must be a valid, uniquely keyed checklist.
test("library templates parse and have unique keys/sourceForms", () => {
  expect(new Set(LIBRARY.map((t) => t.key)).size).toBe(LIBRARY.length);
  expect(new Set(LIBRARY.map((t) => t.template.sourceForm)).size).toBe(LIBRARY.length);
  for (const t of LIBRARY) {
    expect(() => NewChecklistTemplate.parse(t.template)).not.toThrow();
  }
});

test("item numbers are split off the label", () => {
  const leves = LIBRARY.find((t) => t.key === "form-tec-002-1")!;
  const q = leves.template.stages[1]!.questions.find((x) => x.itemCode === "02.12");
  expect(q?.text).toBe("Ferramentas");
});
