import { test, expect } from "bun:test";
import { NewOrdemServico, OrdemServico, OrdemServicoSummary } from "@inspev/schema";

test("ordem row shape conforms to OrdemServico schema", () => {
  const row = {
    id: "00000000-0000-0000-0000-000000000040",
    numero: "1", // bigint comes back from Bun.SQL as a string; schema coerces it
    status: "aberta",
    tipoServico: "csv",
    modalidade: "inicial",
    clienteNome: "Transportadora Exemplo Ltda",
    clienteDocumento: "12.345.678/0001-90",
    clienteContato: "(31) 99999-0000",
    veiculoPlaca: "ABC1D23",
    veiculoChassi: null,
    veiculoDescricao: "Volvo FH 540",
    inspetorId: "00000000-0000-0000-0000-000000000041",
    checklistTemplateId: "00000000-0000-0000-0000-000000000042",
    agendadaPara: new Date(),
    observacoes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  expect(() => OrdemServico.parse(row)).not.toThrow();
});

test("summary row carries denormalized names and nullable links", () => {
  const row = {
    id: "00000000-0000-0000-0000-000000000043",
    numero: "2",
    status: "aberta",
    tipoServico: "outro",
    modalidade: null,
    clienteNome: "Cliente",
    clienteDocumento: null,
    clienteContato: null,
    veiculoPlaca: null,
    veiculoChassi: "9BWZZZ377VT004251",
    veiculoDescricao: null,
    inspetorId: null,
    checklistTemplateId: null,
    agendadaPara: null,
    observacoes: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    inspetorNome: null,
    checklistNome: null,
  };
  expect(() => OrdemServicoSummary.parse(row)).not.toThrow();
});

test("NewOrdemServico normalizes plate/chassis and coerces empty strings to null", () => {
  // A rascunho may lack the client document, but a vehicle is always required.
  const parsed = NewOrdemServico.parse({
    tipoServico: "civ",
    clienteNome: "  Posto Central  ",
    clienteDocumento: "",
    veiculoPlaca: "abc-1d23",
    status: "rascunho",
  });
  expect(parsed.clienteNome).toBe("Posto Central"); // trimmed
  expect(parsed.clienteDocumento).toBeNull(); // empty string → null
  expect(parsed.veiculoPlaca).toBe("ABC1D23"); // normalized

  // Chassis-only vehicle (no plate) is valid.
  expect(
    NewOrdemServico.parse({ tipoServico: "csv", clienteNome: "X", clienteDocumento: "529.982.247-25", veiculoChassi: "9bwzzz377vt004251" }).veiculoChassi,
  ).toBe("9BWZZZ377VT004251");

  expect(() => NewOrdemServico.parse({ tipoServico: "csv", clienteNome: "", veiculoPlaca: "ABC1D23" })).toThrow();
  expect(() => NewOrdemServico.parse({ tipoServico: "invalido", clienteNome: "X", veiculoPlaca: "ABC1D23" })).toThrow();
});

test("a vehicle (plate or chassis) is always required", () => {
  const base = { tipoServico: "csv", clienteNome: "Cliente", clienteDocumento: "529.982.247-25" } as const;
  expect(() => NewOrdemServico.parse(base)).toThrow(); // no vehicle
  expect(() => NewOrdemServico.parse({ ...base, veiculoPlaca: "ABC1D23" })).not.toThrow();
});

test("client document is required unless the OS is a rascunho", () => {
  const base = { tipoServico: "csv", clienteNome: "Cliente", veiculoPlaca: "ABC1D23" } as const;
  // Default status is aberta → document required.
  expect(() => NewOrdemServico.parse(base)).toThrow();
  // rascunho relaxes the document requirement.
  expect(() => NewOrdemServico.parse({ ...base, status: "rascunho" })).not.toThrow();
  expect(NewOrdemServico.parse({ ...base, status: "rascunho", clienteDocumento: "" }).clienteDocumento).toBeNull();
});

test("clienteDocumento accepts valid CPF/CNPJ; rejects bad check digits", () => {
  const base = { tipoServico: "csv", clienteNome: "Cliente", veiculoPlaca: "ABC1D23" } as const;
  expect(NewOrdemServico.parse({ ...base, clienteDocumento: "529.982.247-25" }).clienteDocumento).toBe(
    "529.982.247-25",
  );
  expect(() => NewOrdemServico.parse({ ...base, clienteDocumento: "11.222.333/0001-81" })).not.toThrow();
  expect(() => NewOrdemServico.parse({ ...base, clienteDocumento: "111.111.111-11" })).toThrow();
  expect(() => NewOrdemServico.parse({ ...base, clienteDocumento: "11.222.333/0001-99" })).toThrow();
});
