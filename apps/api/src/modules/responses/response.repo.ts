import { db } from "../../platform/db";
import { parseJsonColumn, parseJsonColumnDeep } from "../../platform/json-column";
import { findTemplate } from "../checklists/checklist.repo";
import type { Signature } from "@inspev/schema";
import type { SQL } from "bun";
import type {
  Answer,
  AnswerPhoto,
  ChecklistResponse,
  ChecklistResponseSummary,
  ChecklistTemplate,
  NewChecklistResponse,
} from "@inspev/schema";

const RESPONSE_COLUMNS = `
  id,
  template_id            as "templateId",
  ordem_servico_id       as "ordemServicoId",
  template_version       as "templateVersion",
  vehicle_plate           as "vehiclePlate",
  vehicle_chassis         as "vehicleChassis",
  status,
  inspector_id            as "inspectorId",
  supersedes_response_id  as "supersedesResponseId",
  started_at              as "startedAt",
  completed_at            as "completedAt",
  created_at              as "createdAt"`;

const ANSWER_COLUMNS = `
  id,
  response_id   as "responseId",
  question_id   as "questionId",
  value,
  number_value  as "numberValue",
  text_value    as "textValue",
  note`;

const PHOTO_COLUMNS = `slot, photo_path as "photoPath"`;

async function loadAnswers(sql: SQL, responseId: string): Promise<Answer[]> {
  const rows: Omit<Answer, "photos">[] = await sql`
    select ${sql.unsafe(ANSWER_COLUMNS)} from answers where response_id = ${responseId} order by id`;
  const photos: (AnswerPhoto & { answerId: string })[] = await sql`
    select answer_id as "answerId", ${sql.unsafe(PHOTO_COLUMNS)}
    from answer_photos ap
    join answers a on a.id = ap.answer_id
    where a.response_id = ${responseId}`;
  const photosByAnswer = new Map<string, AnswerPhoto[]>();
  for (const p of photos) {
    const list = photosByAnswer.get(p.answerId) ?? [];
    list.push({ slot: p.slot, photoPath: p.photoPath });
    photosByAnswer.set(p.answerId, list);
  }
  return rows.map((a) => ({ ...a, photos: photosByAnswer.get(a.id) ?? [] }));
}

async function loadFull(sql: SQL, id: string): Promise<ChecklistResponse | null> {
  const [response] = await sql`
    select ${sql.unsafe(RESPONSE_COLUMNS)} from checklist_responses where id = ${id}`;
  if (!response) return null;
  return { ...response, answers: await loadAnswers(sql, id) };
}

export function findResponse(id: string): Promise<ChecklistResponse | null> {
  return loadFull(db(), id);
}

/**
 * The exact template (stages + questions) as it stood when this response was
 * submitted — captured once at insert (see `insertResponse`) so editing the
 * live template later (which deletes and re-inserts its questions with new
 * ids) can't corrupt this response's laudo/PDF. Null for responses inserted
 * before this snapshot existed; callers should fall back to the live template.
 */
export async function findTemplateSnapshot(responseId: string): Promise<ChecklistTemplate | null> {
  const sql = db();
  const [row] = await sql`select template_snapshot as "templateSnapshot" from checklist_responses where id = ${responseId}`;
  if (!row) return null;
  return parseJsonColumn<ChecklistTemplate | null>(row.templateSnapshot, null);
}

/** The inspector's signature captured with this response, if any. */
export async function findInspectorSignature(responseId: string): Promise<Signature | null> {
  const [row] = await db()`select inspector_signature as "sig" from checklist_responses where id = ${responseId}`;
  const sig = parseJsonColumnDeep<Signature | null>(row?.sig, null);
  return sig ? { ...sig, signedAt: new Date(sig.signedAt) } : null;
}

export function templateExists(id: string): Promise<boolean> {
  return db()`select 1 from checklist_templates where id = ${id} limit 1`.then(
    (rows: unknown[]) => rows.length > 0,
  );
}

/**
 * Whether this inspector may submit this response for this OS, and if not, why.
 * "ok" also covers an idempotent retry of a response already stored (the OS has
 * by then moved past "atribuida"/"em_inspecao" from that same submission, so
 * status alone can't be the gate).
 */
export type SubmissionGate = "ok" | "not_found" | "reassigned" | "already_inspected" | "closed";

export async function submissionGate(osId: string, inspectorId: string, responseId: string): Promise<SubmissionGate> {
  const [row] = await db()`
    select o.inspetor_id as "inspetorId", o.status,
      exists (select 1 from checklist_responses cr where cr.id = ${responseId} and cr.ordem_servico_id = o.id) as "sameResponse",
      exists (select 1 from checklist_responses cr where cr.ordem_servico_id = o.id and cr.id <> ${responseId} and cr.completed_at is not null) as "otherResponse"
    from ordens_servico o where o.id = ${osId}`;
  if (!row) return "not_found";
  if (row.sameResponse) return "ok";
  if (row.inspetorId !== inspectorId) return "reassigned";
  if (row.otherResponse) return "already_inspected";
  if (row.status === "atribuida" || row.status === "em_inspecao") return "ok";
  return "closed";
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
  // Snapshot the template as it stands right now, before the insert, so a
  // concurrent template edit can't race between "read template" and "store
  // response." Taken outside the transaction (a read-only lookup) — fine even
  // if the insert below turns out to be a no-op retry, the snapshot is just
  // unused in that case.
  // Include questions retired since the phone downloaded its copy, so the laudo
  // of an inspection filled against an older version still shows every answer.
  const templateSnapshot = await findTemplate(input.templateId, {
    includeQuestionIds: input.answers.map((a) => a.questionId),
  });
  // The signer's name is resolved here, server-side — never taken from the client.
  let inspectorSignature: Signature | null = null;
  if (input.inspectorSignature) {
    const [ins] = await db()`select name from inspectors where id = ${inspectorId}`;
    inspectorSignature = { ...input.inspectorSignature, signerName: ins?.name ?? "", signerRole: "Inspetor" };
  }

  return await db().begin(async (tx: SQL) => {
    const status = input.completedAt ? "completed" : "draft";
    const [response] = await tx`
      insert into checklist_responses
        (id, template_id, ordem_servico_id, template_version, vehicle_plate, vehicle_chassis,
         status, inspector_id, supersedes_response_id, started_at, completed_at, template_snapshot,
         inspector_signature)
      values
        (${input.id}, ${input.templateId}, ${input.ordemServicoId}, ${input.templateVersion},
         ${input.vehiclePlate ?? null}, ${input.vehicleChassis ?? null}, ${status}, ${inspectorId},
         ${input.supersedesResponseId ?? null}, ${input.startedAt}, ${input.completedAt ?? null},
         ${templateSnapshot ? JSON.stringify(templateSnapshot) : null}::jsonb,
         ${inspectorSignature ? JSON.stringify(inspectorSignature) : null}::jsonb)
      on conflict (id) do nothing
      returning ${tx.unsafe(RESPONSE_COLUMNS)}`;

    if (!response) {
      if (input.completedAt) {
        const hasNaoConforme = input.answers.some((a) => a.value === "nao_conforme");
        const osStatus = hasNaoConforme ? "reprovada" : "aprovada";
        await tx`
          update ordens_servico
          set status = ${osStatus}, updated_at = now()
          where id = ${input.ordemServicoId}`;
      }
      const existing = await loadFull(tx, input.id);
      return { response: existing!, created: false };
    }

    for (const a of input.answers) {
      const [row] = await tx`
        insert into answers (response_id, question_id, value, number_value, text_value, note)
        values (${response.id}, ${a.questionId}, ${a.value ?? null}, ${a.numberValue ?? null},
                ${a.textValue ?? null}, ${a.note ?? null})
        returning id`;
      for (const p of a.photos ?? []) {
        await tx`
          insert into answer_photos (answer_id, slot, photo_path)
          values (${row.id}, ${p.slot}, ${p.photoPath})`;
      }
    }

    if (input.completedAt) {
      const hasNaoConforme = input.answers.some((a) => a.value === "nao_conforme");
      const osStatus = hasNaoConforme ? "reprovada" : "aprovada";
      await tx`
        update ordens_servico
        set status = ${osStatus}, updated_at = now()
        where id = ${input.ordemServicoId}`;
    }

    return { response: { ...response, answers: await loadAnswers(tx, response.id) }, created: true };
  });
}
