import { describe, expect, test } from "bun:test";
import { OrdemServico, compareFila } from "./ordem-servico";

const os = (numero: number, o: { pos?: number | null; p?: "baixa" | "normal" | "alta" | "urgente"; at?: string | null } = {}) => ({
  numero,
  filaPosicao: o.pos ?? null,
  prioridade: o.p ?? "normal",
  agendadaPara: o.at ?? null,
});
const order = (xs: ReturnType<typeof os>[]) => [...xs].sort(compareFila).map((x) => x.numero);

describe("compareFila — the inspector's working order", () => {
  test("arranged positions come first, in order", () => {
    expect(order([os(1), os(2, { pos: 2 }), os(3, { pos: 1 })])).toEqual([3, 2, 1]);
  });
  test("an arranged order beats an unarranged urgent one", () => {
    expect(order([os(1, { p: "urgente" }), os(2, { pos: 1, p: "baixa" })])).toEqual([2, 1]);
  });
  test("unarranged: priority, then scheduled time, then number", () => {
    expect(
      order([
        os(1, { at: "2026-12-03T09:00:00Z" }),
        os(2, { p: "alta", at: "2026-12-04T09:00:00Z" }),
        os(3, { p: "urgente" }),
        os(4, { at: "2026-12-03T08:00:00Z" }),
        os(5, { p: "baixa", at: "2026-12-01T08:00:00Z" }),
        os(6),
      ]),
    ).toEqual([3, 2, 4, 1, 6, 5]);
  });
  test("orders cached before 1.8 parse as normal and unarranged", () => {
    const o = OrdemServico.parse({
      id: "00000000-0000-4000-8000-000000000001", numero: "7", status: "atribuida", tipoServico: "csv", modalidade: null,
      clienteNome: "X", clienteDocumento: null, clienteContato: null, veiculoPlaca: "ABC1D23", veiculoChassi: null,
      veiculoDescricao: null, inspetorId: null, checklistTemplateId: null, agendadaPara: null, observacoes: null,
      createdAt: "2026-12-03T00:00:00Z", updatedAt: "2026-12-03T00:00:00Z",
    });
    expect(o.prioridade).toBe("normal");
    expect(o.filaPosicao).toBeNull();
  });
});
