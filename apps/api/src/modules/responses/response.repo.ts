import { db } from "../../platform/db";
import type { SQL } from "bun";
import type {
  Answer,
  ChecklistResponse,
  ChecklistResponseSummary,
  NewChecklistResponse,
} from "@inspec/schema";

const RESPONSE_COLUMNS = `
  id,
  template_id      as "templateId",
  ordem_servico_id as "ordemServicoId",
  template_version as "templateVersion",
  vehicle_plate    as "vehiclePlate",
  vehicle_chassis  as "vehicleChassis",
  status,
  inspector_id     as "inspectorId",
  started_at       as "startedAt",
  completed_at     as "completedAt",
  created_at       as "createdAt"`;

const ANSWER_COLUMNS = `
  id,
  response_id   as "responseId",
  question_id   as "questionId",
  value,
  number_value  as "numberValue",
  note,
  photo_path    as "photoPath"`;

async function loadFull(sql: SQL, id: string): Promise<ChecklistResponse | null> {
  const [response] = await sql`
    select ${sql.unsafe(RESPONSE_COLUMNS)} from checklist_responses where id = ${id}`;
  if (!response) return null;
  const answers: Answer[] = await sql`
    select ${sql.unsafe(ANSWER_COLUMNS)} from answers where response_id = ${id} order by id`;
  return { ...response, answers };
}

export function findResponse(id: string): Promise<ChecklistResponse | null> {
  return loadFull(db(), id);
}

export function templateExists(id: string): Promise<boolean> {
  return db()`select 1 from checklist_templates where id = ${id} limit 1`.then(
    (rows: unknown[]) => rows.length > 0,
  );
}

/** Whether an OS exists and is assigned to this inspector — an inspection may
 * only be pushed against the inspector's own OS. */
export function ordemAssignedTo(osId: string, inspectorId: string): Promise<boolean> {
  return db()`
    select 1 from ordens_servico where id = ${osId} and inspetor_id = ${inspectorId} limit 1
  `.then((rows: unknown[]) => rows.length > 0);
}

export async function listResponses(opts: {
  templateId?: string;
  limit: number;
}): Promise<ChecklistResponseSummary[]> {
  const sql = db();
  const templateId = opts.templateId ?? null;
  return await sql`
    select ${sql.unsafe(RESPONSE_COLUMNS)},
      (select name from inspectors ins where ins.id = checklist_responses.inspector_id) as "inspectorName",
      (select numero from ordens_servico os where os.id = checklist_responses.ordem_servico_id) as "ordemServicoNumero",
      (select count(*)::int from answers a where a.response_id = checklist_responses.id) as "answerCount",
      (select count(*)::int from answers a where a.response_id = checklist_responses.id and a.value = 'atencao') as "atencaoCount",
      (select count(*)::int from answers a where a.response_id = checklist_responses.id and a.value = 'nao_conforme') as "nonConformingCount",
      (select count(*)::int from answers a where a.response_id = checklist_responses.id and a.value = 'nao_se_aplica') as "naCount"
    from checklist_responses
    where (${templateId}::uuid is null or template_id = ${templateId}::uuid)
    order by created_at desc
    limit ${opts.limit}`;
}

/**
 * Idempotent ingest: the id is client-generated, so a retried sync hits the
 * `on conflict do nothing` and we return the already-stored response unchanged.
 */
export async function insertResponse(
  input: NewChecklistResponse,
  inspectorId: string,
): Promise<{ response: ChecklistResponse; created: boolean }> {
  return await db().begin(async (tx: SQL) => {
    const status = input.completedAt ? "completed" : "draft";
    const [response] = await tx`
      insert into checklist_responses
        (id, template_id, ordem_servico_id, template_version, vehicle_plate, vehicle_chassis, status, inspector_id, started_at, completed_at)
      values
        (${input.id}, ${input.templateId}, ${input.ordemServicoId}, ${input.templateVersion}, ${input.vehiclePlate ?? null},
         ${input.vehicleChassis ?? null}, ${status}, ${inspectorId}, ${input.startedAt}, ${input.completedAt ?? null})
      on conflict (id) do nothing
      returning ${tx.unsafe(RESPONSE_COLUMNS)}`;

    if (!response) {
      const existing = await loadFull(tx, input.id);
      return { response: existing!, created: false };
    }

    const answers: Answer[] = [];
    for (const a of input.answers) {
      const [row] = await tx`
        insert into answers (response_id, question_id, value, number_value, note, photo_path)
        values (${response.id}, ${a.questionId}, ${a.value}, ${a.numberValue ?? null}, ${a.note ?? null}, ${a.photoPath ?? null})
        returning ${tx.unsafe(ANSWER_COLUMNS)}`;
      answers.push(row);
    }
    return { response: { ...response, answers }, created: true };
  });
}
