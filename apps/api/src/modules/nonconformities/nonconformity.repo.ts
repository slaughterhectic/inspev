import { db } from "../../platform/db";
import type { NonConformity, NonConformitySummary, NewNonConformity, UpdateNonConformity } from "@inspev/schema";

const COLUMNS = `
  id, ordem_servico_id as "ordemServicoId", question_id as "questionId",
  descricao, evidencia_photo_path as "evidenciaPhotoPath", disposicao, status,
  reinspecao_ordem_servico_id as "reinspecaoOrdemServicoId",
  created_at as "createdAt", updated_at as "updatedAt"`;

export async function listAll(): Promise<NonConformitySummary[]> {
  const sql = db();
  return await sql`
    select n.id, n.ordem_servico_id as "ordemServicoId", n.question_id as "questionId",
      n.descricao, n.evidencia_photo_path as "evidenciaPhotoPath", n.disposicao, n.status,
      n.reinspecao_ordem_servico_id as "reinspecaoOrdemServicoId",
      n.created_at as "createdAt", n.updated_at as "updatedAt",
      o.numero as "ordemServicoNumero", o.veiculo_placa as "veiculoPlaca", o.veiculo_chassi as "veiculoChassi"
    from nonconformities n
    join ordens_servico o on o.id = n.ordem_servico_id
    order by n.created_at desc`;
}

export async function findNonConformity(id: string): Promise<NonConformity | null> {
  const sql = db();
  const [row] = await sql`select ${sql.unsafe(COLUMNS)} from nonconformities where id = ${id}`;
  return row ?? null;
}

export async function insert(input: NewNonConformity): Promise<NonConformity> {
  const sql = db();
  const [row] = await sql`
    insert into nonconformities (ordem_servico_id, question_id, descricao, evidencia_photo_path)
    values (${input.ordemServicoId}, ${input.questionId ?? null}, ${input.descricao}, ${input.evidenciaPhotoPath ?? null})
    returning ${sql.unsafe(COLUMNS)}`;
  return row;
}

export async function update(id: string, input: UpdateNonConformity): Promise<NonConformity | null> {
  const sql = db();
  const [row] = await sql`
    update nonconformities
    set disposicao = coalesce(${input.disposicao ?? null}, disposicao),
        status = coalesce(${input.status ?? null}, status),
        reinspecao_ordem_servico_id = coalesce(${input.reinspecaoOrdemServicoId ?? null}, reinspecao_ordem_servico_id),
        updated_at = now()
    where id = ${id}
    returning ${sql.unsafe(COLUMNS)}`;
  return row ?? null;
}
