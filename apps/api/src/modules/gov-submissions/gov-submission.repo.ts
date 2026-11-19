import { db } from "../../platform/db";
import type { GovSubmission, NewGovSubmission, UpdateGovSubmission } from "@inspev/schema";

const COLUMNS = `
  id, ordem_servico_id as "ordemServicoId", authority, mode, status, protocolo, attempts,
  created_at as "createdAt", updated_at as "updatedAt"`;

export async function listForOs(osId: string): Promise<GovSubmission[]> {
  const sql = db();
  return await sql`select ${sql.unsafe(COLUMNS)} from gov_submissions where ordem_servico_id = ${osId} order by created_at desc`;
}

export async function insert(input: NewGovSubmission): Promise<GovSubmission> {
  const sql = db();
  const [row] = await sql`
    insert into gov_submissions (ordem_servico_id, authority, mode)
    values (${input.ordemServicoId}, ${input.authority}, ${input.mode})
    returning ${sql.unsafe(COLUMNS)}`;
  return row;
}

export async function update(id: string, input: UpdateGovSubmission): Promise<GovSubmission | null> {
  const sql = db();
  const [row] = await sql`
    update gov_submissions
    set status = coalesce(${input.status ?? null}, status),
        protocolo = coalesce(${input.protocolo ?? null}, protocolo),
        attempts = attempts + 1,
        updated_at = now()
    where id = ${id}
    returning ${sql.unsafe(COLUMNS)}`;
  return row ?? null;
}
