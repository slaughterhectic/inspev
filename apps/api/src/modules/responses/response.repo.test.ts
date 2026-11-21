import { test, expect } from "bun:test";
import { ChecklistResponse } from "@inspev/schema";

test("findResponse row shape conforms to ChecklistResponse schema", () => {
  const row = {
    id: "00000000-0000-0000-0000-000000000010",
    templateId: "00000000-0000-0000-0000-000000000001",
    ordemServicoId: "00000000-0000-0000-0000-000000000030",
    templateVersion: 2,
    vehiclePlate: "ABC1D23",
    vehicleChassis: null,
    status: "completed",
    inspectorId: "00000000-0000-0000-0000-000000000020",
    supersedesResponseId: null,
    startedAt: new Date(),
    completedAt: new Date(),
    createdAt: new Date(),
    answers: [
      {
        id: "00000000-0000-0000-0000-000000000011",
        responseId: "00000000-0000-0000-0000-000000000010",
        questionId: "00000000-0000-0000-0000-000000000002",
        value: "nao_conforme",
        numberValue: null,
        textValue: null,
        note: "Pneu careca",
        photos: [{ slot: "Visão geral", photoPath: "00000000-0000-0000-0000-000000000010/00000000-0000-0000-0000-000000000002/0.jpg" }],
      },
      {
        id: "00000000-0000-0000-0000-000000000012",
        responseId: "00000000-0000-0000-0000-000000000010",
        questionId: "00000000-0000-0000-0000-000000000003",
        value: "conforme",
        numberValue: "3.4", // numeric column comes back as string; schema coerces
        textValue: null,
        note: null,
        photos: [],
      },
    ],
  };

  expect(() => ChecklistResponse.parse(row)).not.toThrow();
});
