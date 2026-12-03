import { describe, expect, test } from "bun:test";
import { QUADRANTES, Question, expandGroupGenerator, groupLayoutOf, minReading } from "./checklist";

describe("quadrant groups", () => {
  test("the generator stamps the layout on every cell; tables stay null", () => {
    const quad = expandGroupGenerator({
      groupKey: "Calotas", rowLabels: ["Dianteira", "Traseira"], columnLabels: [...QUADRANTES],
      textTemplate: "{row} {col}", kind: "numerico", unit: "mm", layout: "quadrantes",
    });
    expect(quad).toHaveLength(8);
    expect(quad.every((q) => q.groupLayout === "quadrantes")).toBe(true);
    const table = expandGroupGenerator({
      groupKey: "Sulco", rowLabels: ["Eixo 1"], columnLabels: ["Esq", "Dir"], textTemplate: "{row} {col}", kind: "numerico", unit: "mm",
    });
    expect(table.every((q) => q.groupLayout === null)).toBe(true);
    expect(groupLayoutOf(quad)).toBe("quadrantes");
    expect(groupLayoutOf(table)).toBe("tabela");
  });

  test("questions cached before 1.7 (no groupLayout) still parse", () => {
    const q = Question.parse({
      id: "00000000-0000-4000-8000-000000000001", templateId: "00000000-0000-4000-8000-000000000002", stageId: null,
      position: 0, text: "x", photoSlots: [], groupKey: null, rowLabel: null, columnLabel: null, kind: "conformidade",
    });
    expect(q.groupLayout).toBeNull();
  });

  test("minimum ignores empty cells", () => {
    expect(minReading([34, null, 23, undefined, 53])).toBe(23);
    expect(minReading([null, undefined])).toBeNull();
  });
});
