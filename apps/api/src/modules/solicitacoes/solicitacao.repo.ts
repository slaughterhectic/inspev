import type { SQL } from "bun";
import { db } from "../../platform/db";
import type { AgendaConfig, DocumentoTipo, NewSolicitacao, UpdateSolicitacao } from "@inspev/schema";

const COLUMNS = `
  s.id, s.numero, s.status, s.tipo_servico as "tipoServico", s.servicos,
  s.agendada_para as "agendadaPara", s.cliente_nome as "clienteNome",
  s.cliente_documento as "clienteDocumento", s.cliente_telefone as "clienteTelefone",
  s.cliente_email as "clienteEmail", s.motorista_nome as "motoristaNome",
  s.motorista_cpf as "motoristaCpf", s.motorista_cnh as "motoristaCnh",
  s.motorista_cnh_validade as "motoristaCnhValidade", s.veiculo_placa as "veiculoPlaca",
  s.veiculo_chassi as "veiculoChassi", s.veiculo_registro as "veiculoRegistro",
  s.certificado_anterior as "certificadoAnterior", s.observacoes, s.origem,
  s.ordem_servico_id as "ordemServicoId", os.numero as "ordemServicoNumero",
  s.motivo_recusa as "motivoRecusa", s.created_at as "createdAt", s.updated_at as "updatedAt",
  coalesce((
    select json_agg(json_build_object(
      'id', d.id, 'tipo', d.tipo, 'nome', d.nome, 'contentType', d.content_type,
      'tamanho', d.tamanho, 'createdAt', d.created_at) order by d.created_at)
    from solicitacao_documentos d where d.solicitacao_id = s.id), '[]'::json) as documentos`;

const FROM = `solicitacoes s left join ordens_servico os on os.id = s.ordem_servico_id`;

// Bun.SQL may hand json columns back as text depending on the driver path; normalize.
function parseJsonFields<T extends Record<string, unknown>>(row: T): T {
  for (const k of ["servicos", "veiculoRegistro", "certificadoAnterior", "origem", "documentos"]) {
    const v = row[k];
    if (typeof v === "string") (row as Record<string, unknown>)[k] = JSON.parse(v);
  }
  return row;
}

export async function listSolicitacoes(): Promise<Record<string, unknown>[]> {
  const sql = db();
  const rows = await sql`select ${sql.unsafe(COLUMNS)} from ${sql.unsafe(FROM)}
    order by (s.status = 'nova') desc, s.agendada_para asc limit 500`;
  return rows.map(parseJsonFields);
}

export async function findSolicitacao(id: string, sql: SQL = db()): Promise<Record<string, unknown> | null> {
  const [row] = await sql`select ${sql.unsafe(COLUMNS)} from ${sql.unsafe(FROM)} where s.id = ${id}`;
  return row ? parseJsonFields(row) : null;
}

export async function countNovas(): Promise<number> {
  const [row] = await db()`select count(*)::int as n from solicitacoes where status = 'nova'`;
  return row?.n ?? 0;
}

/** Start times of every booking that holds a slot in [from, to): open requests + live OSs. */
export async function occupiedBetween(from: Date, to: Date, sql: SQL = db()): Promise<Date[]> {
  const rows = await sql`
    select agendada_para as at from solicitacoes
      where status = 'nova' and agendada_para >= ${from} and agendada_para < ${to}
    union all
    select agendada_para as at from ordens_servico
      where status <> 'cancelada' and agendada_para is not null
        and agendada_para >= ${from} and agendada_para < ${to}`;
  return rows.map((r: { at: Date | string }) => new Date(r.at));
}

type Fields = Omit<UpdateSolicitacao, "agendadaPara"> & { agendadaPara: Date };

function values(input: Fields) {
  return {
    tipo_servico: input.tipoServico,
    servicos: JSON.stringify(input.servicos ?? []),
    agendada_para: input.agendadaPara,
    cliente_nome: input.clienteNome,
    cliente_documento: input.clienteDocumento ?? null,
    cliente_telefone: input.clienteTelefone,
    cliente_email: input.clienteEmail ?? null,
    motorista_nome: input.motoristaNome ?? null,
    motorista_cpf: input.motoristaCpf ?? null,
    motorista_cnh: input.motoristaCnh ?? null,
    motorista_cnh_validade: input.motoristaCnhValidade ?? null,
    veiculo_placa: input.veiculoPlaca ?? null,
    veiculo_chassi: input.veiculoChassi ?? null,
    veiculo_registro: JSON.stringify(input.veiculoRegistro ?? {}),
    certificado_anterior: input.certificadoAnterior ? JSON.stringify(input.certificadoAnterior) : null,
    observacoes: input.observacoes ?? null,
    origem: JSON.stringify(input.origem ?? {}),
  };
}

export async function insertSolicitacao(
  tx: SQL,
  input: NewSolicitacao,
  uploadTokenHash: string,
  uploadExpiresAt: Date,
): Promise<{ id: string; numero: number; agendadaPara: Date }> {
  const v = values(input);
  const [row] = await tx`
    insert into solicitacoes (
      tipo_servico, servicos, agendada_para, cliente_nome, cliente_documento, cliente_telefone,
      cliente_email, motorista_nome, motorista_cpf, motorista_cnh, motorista_cnh_validade,
      veiculo_placa, veiculo_chassi, veiculo_registro, certificado_anterior, observacoes, origem,
      consentimento_em, upload_token_hash, upload_expira_em)
    values (
      ${v.tipo_servico}, ${v.servicos}::jsonb, ${v.agendada_para}, ${v.cliente_nome}, ${v.cliente_documento},
      ${v.cliente_telefone}, ${v.cliente_email}, ${v.motorista_nome}, ${v.motorista_cpf}, ${v.motorista_cnh},
      ${v.motorista_cnh_validade}, ${v.veiculo_placa}, ${v.veiculo_chassi}, ${v.veiculo_registro}::jsonb,
      ${v.certificado_anterior}::jsonb, ${v.observacoes}, ${v.origem}::jsonb,
      now(), ${uploadTokenHash}, ${uploadExpiresAt})
    returning id, numero, agendada_para as "agendadaPara"`;
  return row;
}

export async function updateSolicitacao(id: string, input: UpdateSolicitacao): Promise<boolean> {
  const v = values(input);
  const rows = await db()`
    update solicitacoes set
      tipo_servico = ${v.tipo_servico}, servicos = ${v.servicos}::jsonb, agendada_para = ${v.agendada_para},
      cliente_nome = ${v.cliente_nome}, cliente_documento = ${v.cliente_documento},
      cliente_telefone = ${v.cliente_telefone}, cliente_email = ${v.cliente_email},
      motorista_nome = ${v.motorista_nome}, motorista_cpf = ${v.motorista_cpf}, motorista_cnh = ${v.motorista_cnh},
      motorista_cnh_validade = ${v.motorista_cnh_validade}, veiculo_placa = ${v.veiculo_placa},
      veiculo_chassi = ${v.veiculo_chassi}, veiculo_registro = ${v.veiculo_registro}::jsonb,
      certificado_anterior = ${v.certificado_anterior}::jsonb, observacoes = ${v.observacoes},
      origem = ${v.origem}::jsonb
    where id = ${id} and status = 'nova'
    returning id`;
  return rows.length > 0;
}

export async function setStatus(
  id: string,
  status: "convertida" | "recusada",
  extra: { ordemServicoId?: string; motivoRecusa?: string },
  sql: SQL = db(),
): Promise<boolean> {
  const rows = await sql`
    update solicitacoes set status = ${status},
      ordem_servico_id = coalesce(${extra.ordemServicoId ?? null}::uuid, ordem_servico_id),
      motivo_recusa = ${extra.motivoRecusa ?? null},
      upload_token_hash = null
    where id = ${id} and status = 'nova'
    returning id`;
  return rows.length > 0;
}

export async function findUploadTarget(
  id: string,
): Promise<{ tokenHash: string | null; expiresAt: Date | null; status: string; docs: number } | null> {
  const [row] = await db()`
    select upload_token_hash as "tokenHash", upload_expira_em as "expiresAt", status,
      (select count(*)::int from solicitacao_documentos where solicitacao_id = s.id) as docs
    from solicitacoes s where id = ${id}`;
  return row ?? null;
}

export async function insertDocumento(doc: {
  id: string;
  solicitacaoId: string;
  tipo: DocumentoTipo;
  nome: string;
  contentType: string;
  tamanho: number;
  path: string;
}): Promise<void> {
  await db()`
    insert into solicitacao_documentos (id, solicitacao_id, tipo, nome, content_type, tamanho, path)
    values (${doc.id}, ${doc.solicitacaoId}, ${doc.tipo}, ${doc.nome}, ${doc.contentType}, ${doc.tamanho}, ${doc.path})`;
}

export async function findDocumento(
  solicitacaoId: string,
  docId: string,
): Promise<{ path: string; nome: string; contentType: string } | null> {
  const [row] = await db()`
    select path, nome, content_type as "contentType" from solicitacao_documentos
    where id = ${docId} and solicitacao_id = ${solicitacaoId}`;
  return row ?? null;
}

export async function findByOrdem(osId: string): Promise<string | null> {
  const [row] = await db()`select id from solicitacoes where ordem_servico_id = ${osId} limit 1`;
  return row?.id ?? null;
}

export async function readAgendaConfig(sql: SQL = db()): Promise<unknown | null> {
  const [row] = await sql`select config from agenda_config where id`;
  if (!row) return null;
  return typeof row.config === "string" ? JSON.parse(row.config) : row.config;
}

export async function writeAgendaConfig(config: AgendaConfig): Promise<void> {
  await db()`
    insert into agenda_config (id, config) values (true, ${JSON.stringify(config)}::jsonb)
    on conflict (id) do update set config = excluded.config, updated_at = now()`;
}
