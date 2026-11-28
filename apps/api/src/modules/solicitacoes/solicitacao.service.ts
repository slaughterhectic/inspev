import type { SQL } from "bun";
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  AgendaConfig,
  DEFAULT_AGENDA_CONFIG,
  DOCUMENTO_CONTENT_TYPES,
  MAX_DOCUMENTO_BYTES,
  MAX_DOCUMENTOS_POR_SOLICITACAO,
  NewOrdemServico,
  Solicitacao,
  generateSlots,
  type AgendaSlot,
  type DocumentoTipo,
  type NewSolicitacao,
  type OrdemServico,
  type SolicitacaoCriada,
  type UpdateSolicitacao,
} from "@inspev/schema";
import { db } from "../../platform/db";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../../platform/http";
import { readDocumento, saveDocumento } from "../../platform/storage";
import { createOrdem } from "../ordens-servico/ordem-servico.service";
import * as repo from "./solicitacao.repo";

const UPLOAD_WINDOW_MS = 2 * 60 * 60 * 1000;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const dayStr = (d: Date) => d.toISOString().slice(0, 10);

export async function getAgendaConfig(sql?: SQL): Promise<AgendaConfig> {
  const stored = AgendaConfig.safeParse(await repo.readAgendaConfig(sql));
  return stored.success ? stored.data : DEFAULT_AGENDA_CONFIG;
}

export async function saveAgendaConfig(config: AgendaConfig): Promise<AgendaConfig> {
  await repo.writeAgendaConfig(config);
  return config;
}

/** First instant a slot may start: now + the configured notice. */
function earliestStart(config: AgendaConfig, now = new Date()): Date {
  return new Date(now.getTime() + config.antecedenciaHoras * 3600_000);
}

function lastDay(config: AgendaConfig, now = new Date()): string {
  return dayStr(new Date(now.getTime() + config.horizonteDias * 86400_000));
}

/** Free capacity of every bookable slot in the configured horizon. */
export async function listSlots(): Promise<AgendaSlot[]> {
  const config = await getAgendaConfig();
  const now = new Date();
  const earliest = earliestStart(config, now);
  const slots = generateSlots(config, dayStr(now), lastDay(config, now)).filter((s) => s >= earliest);
  if (slots.length === 0) return [];
  const slotMs = config.slotMinutos * 60_000;
  const busy = await repo.occupiedBetween(slots[0]!, new Date(slots[slots.length - 1]!.getTime() + slotMs));
  return slots.map((inicio) => {
    const t = inicio.getTime();
    const used = busy.filter((b) => b.getTime() >= t && b.getTime() < t + slotMs).length;
    return { inicio, livres: Math.max(0, config.capacidade - used) };
  });
}

/**
 * Books a slot and records the request in one transaction. A transaction-scoped
 * advisory lock serializes concurrent bookings, so two drivers can't both take
 * the last place in a slot.
 */
export async function createSolicitacao(input: NewSolicitacao): Promise<SolicitacaoCriada> {
  const token = randomBytes(24).toString("base64url");
  const sql = db();
  const created = await sql.begin(async (tx: SQL) => {
    await tx`select pg_advisory_xact_lock(hashtext('inspev.agenda'))`;
    const config = await getAgendaConfig(tx);
    const at = input.agendadaPara;
    const valid = generateSlots(config, dayStr(new Date()), lastDay(config)).some((s) => s.getTime() === at.getTime());
    if (!valid || at < earliestStart(config)) {
      throw new ConflictError("Este horário não está disponível. Escolha outro.", "slot_invalido");
    }
    const slotEnd = new Date(at.getTime() + config.slotMinutos * 60_000);
    const used = (await repo.occupiedBetween(at, slotEnd, tx)).length;
    if (used >= config.capacidade) {
      throw new ConflictError("Este horário acabou de ser preenchido. Escolha outro.", "slot_esgotado");
    }
    return repo.insertSolicitacao(tx, input, sha256(token), new Date(Date.now() + UPLOAD_WINDOW_MS));
  });
  return { ...created, numero: Number(created.numero), uploadToken: token };
}

/** Sniffs the real file type from its first bytes — never trust the declared one. */
function sniff(data: ArrayBuffer): (typeof DOCUMENTO_CONTENT_TYPES)[number] | null {
  const b = new Uint8Array(data.slice(0, 12));
  const ascii = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  return null;
}

const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Attaches one document to a request the website just created (token-gated, time-boxed). */
export async function attachDocumento(
  solicitacaoId: string,
  token: string | undefined,
  tipo: DocumentoTipo,
  nome: string,
  data: ArrayBuffer,
): Promise<{ id: string }> {
  const target = await repo.findUploadTarget(solicitacaoId);
  if (!target) throw new NotFoundError("Solicitação");
  const given = Buffer.from(sha256(token ?? ""));
  const expected = Buffer.from(target.tokenHash ?? "");
  if (!token || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new ForbiddenError("Envio de documentos não autorizado");
  }
  if (target.status !== "nova" || !target.expiresAt || new Date(target.expiresAt) < new Date()) {
    throw new ForbiddenError("O prazo para enviar documentos desta solicitação terminou");
  }
  if (target.docs >= MAX_DOCUMENTOS_POR_SOLICITACAO) throw new ValidationError("Limite de documentos atingido");
  if (data.byteLength === 0) throw new ValidationError("Arquivo vazio");
  if (data.byteLength > MAX_DOCUMENTO_BYTES) throw new ValidationError("Arquivo maior que 10 MB");
  const contentType = sniff(data);
  if (!contentType) throw new ValidationError("Formato não aceito: envie PDF, JPG, PNG ou WebP");

  const id = randomUUID();
  const path = `${solicitacaoId}/${id}.${EXT[contentType]}`;
  await saveDocumento(path, data, contentType);
  const safeName = nome.replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 120) || `${tipo}.${EXT[contentType]}`;
  await repo.insertDocumento({ id, solicitacaoId, tipo, nome: safeName, contentType, tamanho: data.byteLength, path });
  return { id };
}

export async function listSolicitacoes(): Promise<Solicitacao[]> {
  return (await repo.listSolicitacoes()).map((r) => Solicitacao.parse(r));
}

export async function getSolicitacao(id: string): Promise<Solicitacao> {
  const row = await repo.findSolicitacao(id);
  if (!row) throw new NotFoundError("Solicitação");
  return Solicitacao.parse(row);
}

export const countNovas = repo.countNovas;
export const findByOrdem = repo.findByOrdem;

export async function updateSolicitacao(id: string, input: UpdateSolicitacao): Promise<Solicitacao> {
  const ok = await repo.updateSolicitacao(id, input);
  if (!ok) {
    await getSolicitacao(id); // 404 if missing
    throw new ConflictError("Esta solicitação já foi tratada e não pode mais ser editada.");
  }
  return getSolicitacao(id);
}

export async function recusarSolicitacao(id: string, motivo: string): Promise<Solicitacao> {
  const ok = await repo.setStatus(id, "recusada", { motivoRecusa: motivo });
  if (!ok) {
    await getSolicitacao(id);
    throw new ConflictError("Esta solicitação já foi tratada.");
  }
  return getSolicitacao(id);
}

export async function getDocumento(solicitacaoId: string, docId: string) {
  const doc = await repo.findDocumento(solicitacaoId, docId);
  if (!doc) throw new NotFoundError("Documento");
  const stored = await readDocumento(doc.path);
  if (!stored) throw new NotFoundError("Documento");
  return { ...stored, nome: doc.nome, contentType: doc.contentType };
}

/** Everything that doesn't fit an OS column goes into its notes, so nothing is lost. */
function notesFor(s: Solicitacao): string {
  const lines = [`Pedido online nº ${s.numero}.`];
  if (s.servicos.length) lines.push(`Serviços: ${s.servicos.join(", ")}.`);
  const driver = [s.motoristaNome, s.motoristaCpf && `CPF ${s.motoristaCpf}`, s.motoristaCnh && `CNH ${s.motoristaCnh}`]
    .filter(Boolean)
    .join(" · ");
  if (driver) lines.push(`Condutor: ${driver}${s.motoristaCnhValidade ? ` (validade ${s.motoristaCnhValidade})` : ""}.`);
  const c = s.certificadoAnterior;
  if (c && (c.numero || c.emitidoEm || c.validade)) {
    lines.push(
      `Certificado anterior: ${[c.numero && `nº ${c.numero}`, c.emitidoEm && `emitido ${c.emitidoEm}`, c.validade && `validade ${c.validade}`].filter(Boolean).join(", ")}.`,
    );
  }
  if (s.observacoes) lines.push(`Obs. do cliente: ${s.observacoes}`);
  return lines.join("\n").slice(0, 2000);
}

/**
 * Turns a reviewed request into a service order: client, vehicle, CRLV data
 * and the booked time carry over; it opens as `aberta` when the client's
 * CPF/CNPJ is known, otherwise as `rascunho` (documentation pending).
 */
export async function converterSolicitacao(id: string): Promise<OrdemServico> {
  const s = await getSolicitacao(id);
  if (s.status !== "nova") throw new ConflictError("Esta solicitação já foi tratada.");
  const contato = [s.clienteTelefone, s.clienteEmail].filter(Boolean).join(" · ");
  const input = NewOrdemServico.parse({
    status: s.clienteDocumento ? "aberta" : "rascunho",
    tipoServico: s.tipoServico,
    modalidade: s.certificadoAnterior?.numero ? "periodica" : null,
    clienteNome: s.clienteNome,
    clienteDocumento: s.clienteDocumento,
    clienteContato: contato,
    veiculoPlaca: s.veiculoPlaca,
    veiculoChassi: s.veiculoChassi,
    veiculoDescricao: s.veiculoRegistro.marcaModelo ?? null,
    agendadaPara: s.agendadaPara,
    observacoes: notesFor(s),
    veiculoRegistro: s.veiculoRegistro,
  });
  const os = await createOrdem(input);
  const ok = await repo.setStatus(id, "convertida", { ordemServicoId: os.id });
  if (!ok) throw new ConflictError("Esta solicitação foi tratada por outra pessoa ao mesmo tempo.");
  return os;
}
