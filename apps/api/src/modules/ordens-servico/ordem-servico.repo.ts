import { db } from "../../platform/db";
import type { NewOrdemServico, OrdemServico, OrdemServicoSummary, Prioridade, UpdateOrdemServico } from "@inspev/schema";

/**
 * Data-access layer for service orders. Columns are aliased to camelCase so
 * rows line up with the OrdemServico Zod schema with no mapping step. Reads
 * return `OrdemServicoSummary`, joining the assigned inspector and chosen
 * checklist names for the dashboard list.
 */

const OS_COLUMNS = `
  id,
  numero,
  status,
  tipo_servico          as "tipoServico",
  modalidade,
  cliente_nome          as "clienteNome",
  cliente_documento     as "clienteDocumento",
  cliente_contato       as "clienteContato",
  veiculo_placa         as "veiculoPlaca",
  veiculo_chassi        as "veiculoChassi",
  veiculo_descricao     as "veiculoDescricao",
  inspetor_id           as "inspetorId",
  checklist_template_id as "checklistTemplateId",
  agendada_para         as "agendadaPara",
  observacoes,
  prioridade,
  fila_posicao          as "filaPosicao",
  created_at            as "createdAt",
  updated_at            as "updatedAt"`;

const OS_COLUMNS_Q = `
  o.id,
  o.numero,
  o.status,
  o.tipo_servico          as "tipoServico",
  o.modalidade,
  o.cliente_nome          as "clienteNome",
  o.cliente_documento     as "clienteDocumento",
  o.cliente_contato       as "clienteContato",
  o.veiculo_placa         as "veiculoPlaca",
  o.veiculo_chassi        as "veiculoChassi",
  o.veiculo_descricao     as "veiculoDescricao",
  o.inspetor_id           as "inspetorId",
  o.checklist_template_id as "checklistTemplateId",
  o.agendada_para         as "agendadaPara",
  o.observacoes,
  o.prioridade,
  o.fila_posicao          as "filaPosicao",
  o.created_at            as "createdAt",
  o.updated_at            as "updatedAt"`;

const SUMMARY_JOIN = `
  left join inspectors i on i.id = o.inspetor_id
  left join checklist_templates t on t.id = o.checklist_template_id`;

const SUMMARY_COLUMNS = `
  i.name as "inspetorNome",
  t.name as "checklistNome",
  t.version as "checklistVersion"`;

export async function listOrdens(): Promise<OrdemServicoSummary[]> {
  const sql = db();
  return await sql`
    select ${sql.unsafe(OS_COLUMNS_Q)}, ${sql.unsafe(SUMMARY_COLUMNS)}
    from ordens_servico o
    ${sql.unsafe(SUMMARY_JOIN)}
    order by o.numero desc`;
}

export async function findOrdem(id: string): Promise<OrdemServicoSummary | null> {
  const sql = db();
  const [ordem] = await sql`
    select ${sql.unsafe(OS_COLUMNS_Q)}, ${sql.unsafe(SUMMARY_COLUMNS)}
    from ordens_servico o
    ${sql.unsafe(SUMMARY_JOIN)}
    where o.id = ${id}`;
  return ordem ?? null;
}

/** The OSes an inspector should work on: assigned to them and not yet emitted. */
export async function listAssignedTo(inspectorId: string): Promise<OrdemServicoSummary[]> {
  const sql = db();
  return await sql`
    select ${sql.unsafe(OS_COLUMNS_Q)}, ${sql.unsafe(SUMMARY_COLUMNS)}
    from ordens_servico o
    ${sql.unsafe(SUMMARY_JOIN)}
    where o.inspetor_id = ${inspectorId}
      and o.status in ('atribuida','em_inspecao')
    order by o.fila_posicao asc nulls last,
      case o.prioridade when 'urgente' then 0 when 'alta' then 1 when 'normal' then 2 else 3 end,
      o.agendada_para asc nulls last, o.numero asc`;
}

export async function insertOrdem(input: NewOrdemServico): Promise<OrdemServico> {
  const sql = db();
  const [ordem] = await sql`
    insert into ordens_servico (
      status, tipo_servico, modalidade, cliente_nome, cliente_documento, cliente_contato,
      veiculo_placa, veiculo_chassi, veiculo_descricao, inspetor_id, checklist_template_id,
      agendada_para, observacoes, prioridade
    ) values (
      ${input.status ?? "aberta"}, ${input.tipoServico}, ${input.modalidade ?? null}, ${input.clienteNome},
      ${input.clienteDocumento ?? null}, ${input.clienteContato ?? null},
      ${input.veiculoPlaca ?? null}, ${input.veiculoChassi ?? null}, ${input.veiculoDescricao ?? null},
      ${input.inspetorId ?? null}, ${input.checklistTemplateId ?? null},
      ${input.agendadaPara ?? null}, ${input.observacoes ?? null}, ${input.prioridade ?? "normal"}
    )
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem;
}

/**
 * Updates the editable fields. Status is *not* one of them by default — it's
 * system-managed (create/atribuir/claim/…), so an edit preserves the current
 * status unless one is explicitly passed. Returns null if the OS doesn't exist.
 */
export async function updateOrdem(id: string, input: UpdateOrdemServico): Promise<OrdemServico | null> {
  const sql = db();
  const [ordem] = await sql`
    update ordens_servico
    set fila_posicao          = case when inspetor_id is distinct from ${input.inspetorId ?? null}::uuid then null else fila_posicao end,
        tipo_servico          = ${input.tipoServico},
        modalidade            = ${input.modalidade ?? null},
        cliente_nome          = ${input.clienteNome},
        cliente_documento     = ${input.clienteDocumento ?? null},
        cliente_contato       = ${input.clienteContato ?? null},
        veiculo_placa         = ${input.veiculoPlaca ?? null},
        veiculo_chassi        = ${input.veiculoChassi ?? null},
        veiculo_descricao     = ${input.veiculoDescricao ?? null},
        inspetor_id           = ${input.inspetorId ?? null},
        checklist_template_id = ${input.checklistTemplateId ?? null},
        agendada_para         = ${input.agendadaPara ?? null},
        observacoes           = ${input.observacoes ?? null},
        prioridade            = coalesce(${input.prioridade ?? null}, prioridade),
        status                = coalesce(${input.status ?? null}, status),
        updated_at            = now()
    where id = ${id}
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem ?? null;
}

/** Assigns the OS to an inspector with a checklist and moves it to `atribuida`. */
export async function assignOrdem(
  id: string,
  inspetorId: string,
  checklistTemplateId: string,
): Promise<OrdemServico | null> {
  const sql = db();
  const [ordem] = await sql`
    update ordens_servico
    set fila_posicao          = case when inspetor_id is distinct from ${inspetorId}::uuid then null else fila_posicao end,
        inspetor_id           = ${inspetorId},
        checklist_template_id = ${checklistTemplateId},
        status                = 'atribuida',
        updated_at            = now()
    where id = ${id}
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem ?? null;
}

/**
 * The work-order-QR fast path: claim an unassigned-but-ready OS for the
 * scanning inspector. Only succeeds if nobody is assigned yet — a conflicting
 * claim is a 409 the caller surfaces as "already taken", not a silent steal.
 */
export async function claimOrdem(id: string, inspetorId: string): Promise<OrdemServico | null> {
  const sql = db();
  const [ordem] = await sql`
    update ordens_servico
    set inspetor_id  = ${inspetorId},
        fila_posicao = null,
        status       = 'atribuida',
        updated_at   = now()
    where id = ${id} and inspetor_id is null
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem ?? null;
}

/** The phone opened the order to inspect it: `atribuida` → `em_inspecao` (only for its own inspector). */
export async function markInspectionStarted(id: string, inspetorId: string): Promise<OrdemServico | null> {
  const sql = db();
  const [ordem] = await sql`
    update ordens_servico set status = 'em_inspecao', updated_at = now()
    where id = ${id} and inspetor_id = ${inspetorId} and status = 'atribuida'
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem ?? null;
}

/** An order handed to a different inspector restarts at `atribuida` (or `aberta` without one). */
export async function resetStartedStatus(id: string): Promise<OrdemServico | null> {
  const sql = db();
  const [ordem] = await sql`
    update ordens_servico
    set status = case when inspetor_id is null then 'aberta' else 'atribuida' end, updated_at = now()
    where id = ${id} and status = 'em_inspecao'
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem ?? null;
}

/** Deletes an OS. Returns false if it didn't exist. */
export async function deleteOrdem(id: string): Promise<boolean> {
  const sql = db();
  const deleted = await sql`delete from ordens_servico where id = ${id} returning id`;
  return deleted.length > 0;
}

/** Calendar move: only the scheduled time changes. */
export async function setSchedule(id: string, agendadaPara: Date | null): Promise<OrdemServico | null> {
  const sql = db();
  const [ordem] = await sql`
    update ordens_servico set agendada_para = ${agendadaPara}, updated_at = now()
    where id = ${id}
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem ?? null;
}

/** Back to the unassigned queue: only an order not yet being inspected. */
export async function unassignOrdem(id: string): Promise<OrdemServico | null> {
  const sql = db();
  const [ordem] = await sql`
    update ordens_servico
    set inspetor_id = null, fila_posicao = null, status = 'aberta', updated_at = now()
    where id = ${id} and status = 'atribuida'
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem ?? null;
}

/**
 * Keeps status and assignment consistent after a plain edit: an open order
 * that now has an inspector and a checklist is "atribuída" (that's what puts it
 * on the inspector's phone queue), and an "atribuída" one whose inspector was
 * cleared goes back to "aberta".
 */
export async function reconcileAssignmentStatus(id: string): Promise<OrdemServico | null> {
  const sql = db();
  const [ordem] = await sql`
    update ordens_servico
    set status = case
          when status = 'aberta' and inspetor_id is not null and checklist_template_id is not null then 'atribuida'
          when status = 'atribuida' and inspetor_id is null then 'aberta'
          else status end,
        updated_at = now()
    where id = ${id}
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem ?? null;
}

/** Board: an order's priority. */
export async function setPrioridade(id: string, prioridade: Prioridade): Promise<OrdemServico | null> {
  const sql = db();
  const [ordem] = await sql`
    update ordens_servico set prioridade = ${prioridade}, updated_at = now()
    where id = ${id}
    returning ${sql.unsafe(OS_COLUMNS)}`;
  return ordem ?? null;
}

/** Ids of the orders currently in an inspector's active queue. */
export async function activeQueueIds(inspectorId: string): Promise<string[]> {
  const rows: { id: string }[] = await db()`
    select id from ordens_servico
    where inspetor_id = ${inspectorId} and status in ('atribuida','em_inspecao')`;
  return rows.map((r) => r.id);
}

/**
 * Board: stores an inspector's arranged queue in one transaction — 1..n for
 * the given ids, and no position for the rest of that inspector's orders.
 */
export async function arrangeFila(inspectorId: string, ordemIds: string[]): Promise<void> {
  await db().begin(async (tx) => {
    await tx`update ordens_servico set fila_posicao = null where inspetor_id = ${inspectorId} and fila_posicao is not null`;
    for (const [i, id] of ordemIds.entries()) {
      await tx`update ordens_servico set fila_posicao = ${i + 1}, updated_at = now() where id = ${id} and inspetor_id = ${inspectorId}`;
    }
  });
}
