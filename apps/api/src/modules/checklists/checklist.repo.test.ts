import { test, expect } from "bun:test";
import { ChecklistTemplate } from "@inspev/schema";

/**
 * With no ORM, nothing mechanically guarantees the columns the repo SELECTs
 * (aliased to camelCase) match the domain schema. This test parses a row shaped
 * exactly like what `findTemplate` returns through the schema, so a drift
 * between the SQL aliases and the Zod model fails CI instead of production.
 */
test("findTemplate row shape conforms to ChecklistTemplate schema", () => {
  const row = {
    id: "00000000-0000-0000-0000-000000000001",
    name: "Inspeção veicular básica",
    description: null,
    serviceType: "csv",
    sourceForm: "FORM-TEC-002.1 rev. 00",
    isActive: true,
    version: 1,
    createdAt: new Date(), // Bun.SQL returns Date for timestamptz
    updatedAt: new Date(),
    stages: [
      {
        id: "00000000-0000-0000-0000-000000000010",
        templateId: "00000000-0000-0000-0000-000000000001",
        position: 0,
        name: "Etapa 1",
      },
    ],
    questions: [
      {
        id: "00000000-0000-0000-0000-000000000002",
        templateId: "00000000-0000-0000-0000-000000000001",
        stageId: "00000000-0000-0000-0000-000000000010",
        position: 0,
        text: "Pneus em bom estado?",
        photoSlots: ["Visão geral"],
        groupKey: null,
        rowLabel: null,
        columnLabel: null,
        itemCode: "08.03",
        // A conformity question stores nulls for the numeric columns; the schema
        // strips them via the discriminated union.
        kind: "conformidade",
        unit: null,
        decimals: null,
        min: null,
        max: null,
        code: null,
      },
      {
        id: "00000000-0000-0000-0000-000000000003",
        templateId: "00000000-0000-0000-0000-000000000001",
        stageId: "00000000-0000-0000-0000-000000000010",
        position: 1,
        text: "Profundidade do sulco — 1º eixo esquerdo",
        photoSlots: [],
        groupKey: "Sulco dos pneus (mm)",
        rowLabel: "1º eixo",
        columnLabel: "Esquerdo",
        itemCode: null,
        kind: "numerico",
        unit: "mm",
        decimals: 1,
        min: 1.6, // double precision → number
        max: null,
        code: "sulco.eixo1.esq",
        instrumentCode: "PI060",
      },
    ],
  };

  expect(() => ChecklistTemplate.parse(row)).not.toThrow();
});
