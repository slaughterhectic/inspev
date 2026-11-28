import { describe, expect, test } from "bun:test";
import { DEFAULT_AGENDA_CONFIG, NewSolicitacao, generateSlots, serviceTypeForSiteService } from "./solicitacao";

describe("generateSlots", () => {
  test("follows weekday hours in Betim time and skips closed days", () => {
    // 2026-11-28 is a Saturday (08–12), 29 Sunday (closed), 30 Monday (08–17)
    const slots = generateSlots(DEFAULT_AGENDA_CONFIG, "2026-11-28", "2026-11-30");
    const iso = slots.map((d) => d.toISOString());
    expect(iso.slice(0, 4)).toEqual([
      "2026-11-28T11:00:00.000Z",
      "2026-11-28T12:00:00.000Z",
      "2026-11-28T13:00:00.000Z",
      "2026-11-28T14:00:00.000Z",
    ]);
    expect(iso.some((s) => s.startsWith("2026-11-29"))).toBe(false);
    expect(iso.filter((s) => s.startsWith("2026-11-30"))).toHaveLength(9);
  });

  test("holidays are closed", () => {
    const slots = generateSlots({ ...DEFAULT_AGENDA_CONFIG, fechados: ["2026-11-30"] }, "2026-11-30", "2026-11-30");
    expect(slots).toHaveLength(0);
  });

  test("a slot never runs past closing time", () => {
    const cfg = { ...DEFAULT_AGENDA_CONFIG, slotMinutos: 90 };
    const last = generateSlots(cfg, "2026-11-30", "2026-11-30").at(-1)!;
    expect(last.toISOString()).toBe("2026-11-30T18:30:00.000Z"); // 15:30 local + 90 min = 17:00
  });
});

describe("NewSolicitacao", () => {
  const base = {
    tipoServico: "civ",
    clienteNome: "Fulano",
    clienteTelefone: "(31) 99999-0000",
    veiculoPlaca: "abc-1d23",
    agendadaPara: "2026-11-30T13:00:00.000Z",
    consentimento: true,
  };
  test("normalizes plate and phone", () => {
    const p = NewSolicitacao.parse(base);
    expect(p.veiculoPlaca).toBe("ABC1D23");
    expect(p.clienteTelefone).toBe("31999990000");
  });
  test("requires consent, a vehicle and valid documents", () => {
    expect(NewSolicitacao.safeParse({ ...base, consentimento: false }).success).toBe(false);
    expect(NewSolicitacao.safeParse({ ...base, veiculoPlaca: "" }).success).toBe(false);
    expect(NewSolicitacao.safeParse({ ...base, clienteDocumento: "123.456.789-00" }).success).toBe(false);
    expect(NewSolicitacao.safeParse({ ...base, clienteDocumento: "529.982.247-25" }).success).toBe(true);
  });
  test("rejects the honeypot", () => {
    expect(NewSolicitacao.safeParse({ ...base, website: "spam" }).success).toBe(false);
  });
});

test("site service ids map to OS service types", () => {
  expect(serviceTypeForSiteService("cipp-6i")).toBe("cipp");
  expect(serviceTypeForSiteService("csv-semi")).toBe("csv");
  expect(serviceTypeForSiteService("ruido")).toBe("outro");
});
