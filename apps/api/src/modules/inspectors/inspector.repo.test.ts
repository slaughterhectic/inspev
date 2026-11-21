import { test, expect } from "bun:test";
import { Inspector, InspectorWithAccess, NewInspector } from "@inspev/schema";

test("inspector row shape conforms to Inspector schema", () => {
  const row = {
    id: "00000000-0000-0000-0000-000000000030",
    name: "Maria Souza",
    cpf: "52998224725",
    email: "maria.souza@example.com",
    isResponsavelTecnico: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  expect(() => Inspector.parse(row)).not.toThrow();
});

test("read row carries derived access state", () => {
  const row = {
    id: "00000000-0000-0000-0000-000000000031",
    name: "João da Silva",
    cpf: "52998224725",
    email: null,
    isResponsavelTecnico: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    accessStatus: "active",
    deviceExpiresAt: new Date(),
    deviceLastSeenAt: new Date(),
    devicePairedAt: new Date(),
  };
  expect(() => InspectorWithAccess.parse(row)).not.toThrow();
});

test("NewInspector validates CPF check digits", () => {
  const base = { name: "Fulano", cpf: "529.982.247-25" };
  const parsed = NewInspector.parse(base);
  expect(parsed.cpf).toBe("52998224725"); // punctuation stripped

  expect(() => NewInspector.parse({ name: "Fulano", cpf: "11111111111" })).toThrow();
  expect(() => NewInspector.parse({ name: "Fulano", cpf: "12345678900" })).toThrow();
});
