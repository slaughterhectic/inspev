import { db } from "../../platform/db";
import { parseJsonColumn } from "../../platform/json-column";
import type { SQL } from "bun";
import type {
  ChecklistStage,
  ChecklistTemplate,
  ChecklistTemplateSummary,
  NewChecklistTemplate,
  Question,
  UpdateChecklistTemplate,
} from "@inspev/schema";

/** `photo_slots` is jsonb — Bun's SQL client hands it back as raw text. */
function parseQuestionRow(row: Question): Question {
  return { ...row, photoSlots: parseJsonColumn<string[]>(row.photoSlots, []) };
}

/**
 * Data-access layer for checklist templates. Every query selects columns with
 * camelCase aliases so the returned rows line up with the Zod domain schemas
 * without a separate mapping step.
 */

const TEMPLATE_COLUMNS = `
  id,
  name,
  description,
  service_type as "serviceType",
  source_form as "sourceForm",
  is_active   as "isActive",
  version,
  created_at  as "createdAt",
  updated_at  as "updatedAt"`;

const QUESTION_COLUMNS = `
  id,
  template_id     as "templateId",
  stage_id        as "stageId",
  position,
  text,
  photo_slots     as "photoSlots",
  group_key       as "groupKey",
  row_label       as "rowLabel",
  column_label    as "columnLabel",
  kind,
  unit,
  decimals,
  min,
  max,
  code,
  instrument_code as "instrumentCode",
  item_code       as "itemCode",
  group_layout    as "groupLayout"`;

const STAGE_COLUMNS = `
  id,
  template_id as "templateId",
  position,
  name`;

export async function listTemplates(): Promise<ChecklistTemplateSummary[]> {
  const sql = db();
  return await sql`
    select ${sql.unsafe(TEMPLATE_COLUMNS)},
      (select count(*)::int from questions q where q.template_id = checklist_templates.id and q.deleted_at is null) as "questionCount"
    from checklist_templates
    order by created_at desc`;
}

/**
 * The live template: its stages and **current** questions (retired ones are
 * left out). `opts.includeQuestionIds` additionally pulls retired questions with
 * those ids — used to snapshot a response filled against an older version, so
 * its laudo still shows every question it actually answered.
 */
export async function findTemplate(
  id: string,
  opts: { includeQuestionIds?: string[] } = {},
): Promise<ChecklistTemplate | null> {
  const sql = db();
  const extra = opts.includeQuestionIds ?? [];
  const [template] = await sql`
    select ${sql.unsafe(TEMPLATE_COLUMNS)}
    from checklist_templates
    where id = ${id}`;
  if (!template) return null;

  const stages: ChecklistStage[] = await sql`
    select ${sql.unsafe(STAGE_COLUMNS)}
    from checklist_stages
    where template_id = ${id}
    order by position asc`;

  const questionRows: Question[] = await sql`
    select ${sql.unsafe(QUESTION_COLUMNS)}
    from questions
    where template_id = ${id}
      and (deleted_at is null or id = any(${sql.array(extra.length ? extra : ["00000000-0000-0000-0000-000000000000"], "uuid")}))
    order by position asc`;

  return { ...template, stages, questions: questionRows.map(parseQuestionRow) };
}

/**
 * Inserts a template's stages and their questions inside an open transaction.
 * Questions get a template-wide `position` that increases across stages, so
 * their original order is preserved when read back as a flat list.
 */
async function insertStages(
  tx: SQL,
  templateId: string,
  input: NewChecklistTemplate,
): Promise<{ stages: ChecklistStage[]; questions: Question[] }> {
  const stages: ChecklistStage[] = [];
  const questions: Question[] = [];
  let position = 0;
  for (const [stagePosition, stage] of input.stages.entries()) {
    const [stageRow] = await tx`
      insert into checklist_stages (template_id, position, name)
      values (${templateId}, ${stagePosition}, ${stage.name})
      returning ${tx.unsafe(STAGE_COLUMNS)}`;
    stages.push(stageRow);
    for (const q of stage.questions) {
      // Numeric config only exists on the 'numerico' variant; other kinds
      // store nulls for those columns.
      const num = q.kind === "numerico" ? q : null;
      const [row] = await tx`
        insert into questions
          (template_id, stage_id, position, text, photo_slots, group_key, row_label, column_label,
           kind, unit, decimals, min, max, code, instrument_code, item_code, group_layout)
        values
          (${templateId}, ${stageRow.id}, ${position}, ${q.text}, ${JSON.stringify(q.photoSlots)}::jsonb,
           ${q.groupKey}, ${q.rowLabel}, ${q.columnLabel}, ${q.kind},
           ${num?.unit ?? null}, ${num?.decimals ?? null}, ${num?.min ?? null}, ${num?.max ?? null},
           ${num?.code ?? null}, ${num?.instrumentCode ?? null}, ${q.itemCode ?? null}, ${q.groupLayout ?? null})
        returning ${tx.unsafe(QUESTION_COLUMNS)}`;
      questions.push(parseQuestionRow(row));
      position += 1;
    }
  }
  return { stages, questions };
}

export async function insertTemplate(input: NewChecklistTemplate): Promise<ChecklistTemplate> {
  const sql = db();
  return await sql.begin(async (tx: SQL) => {
    const [template] = await tx`
      insert into checklist_templates (name, description, service_type, source_form, is_active)
      values (${input.name}, ${input.description ?? null}, ${input.serviceType ?? null},
              ${input.sourceForm ?? null}, ${input.isActive ?? true})
      returning ${tx.unsafe(TEMPLATE_COLUMNS)}`;

    const { stages, questions } = await insertStages(tx, template.id, input);
    return { ...template, stages, questions };
  });
}

/**
 * Saves an edited template **in place**. Stages and questions that come back
 * with their `id` are updated (the id stays stable); ones without an id are
 * inserted; ones no longer present are retired — stages are deleted (questions
 * reference them `on delete set null`), questions get `deleted_at` and are never
 * hard-deleted. Stable ids are what let a phone that is mid-inspection (maybe
 * offline) merge the new version into its draft, and let an inspection filled
 * against the old version still be accepted: every question it answered exists.
 * The `bump_template_version` trigger advances `version` on the UPDATE.
 */
export async function updateTemplate(
  id: string,
  input: UpdateChecklistTemplate,
): Promise<ChecklistTemplate | null> {
  const saved = await db().begin(async (tx: SQL) => {
    const [template] = await tx`
      update checklist_templates
      set name = ${input.name},
          description = ${input.description ?? null},
          service_type = ${input.serviceType ?? null},
          source_form = ${input.sourceForm ?? null},
          is_active = ${input.isActive ?? true}
      where id = ${id}
      returning ${tx.unsafe(TEMPLATE_COLUMNS)}`;
    if (!template) return null;

    const existingStages: { id: string }[] = await tx`select id from checklist_stages where template_id = ${id}`;
    const stageIds = new Set(existingStages.map((r) => r.id));
    const existingQuestions: { id: string }[] = await tx`select id from questions where template_id = ${id}`;
    const questionIds = new Set(existingQuestions.map((r) => r.id));

    const keptStages = new Set<string>();
    const keptQuestions = new Set<string>();
    let position = 0;
    for (const [stagePosition, stage] of input.stages.entries()) {
      let stageId: string;
      if (stage.id && stageIds.has(stage.id) && !keptStages.has(stage.id)) {
        await tx`update checklist_stages set position = ${stagePosition}, name = ${stage.name} where id = ${stage.id}`;
        stageId = stage.id;
      } else {
        const [row] = await tx`
          insert into checklist_stages (template_id, position, name)
          values (${id}, ${stagePosition}, ${stage.name})
          returning id`;
        stageId = row.id;
      }
      keptStages.add(stageId);

      for (const q of stage.questions) {
        const num = q.kind === "numerico" ? q : null;
        if (q.id && questionIds.has(q.id) && !keptQuestions.has(q.id)) {
          await tx`
            update questions set
              stage_id = ${stageId}, position = ${position}, text = ${q.text},
              photo_slots = ${JSON.stringify(q.photoSlots)}::jsonb,
              group_key = ${q.groupKey}, row_label = ${q.rowLabel}, column_label = ${q.columnLabel},
              kind = ${q.kind}, unit = ${num?.unit ?? null}, decimals = ${num?.decimals ?? null},
              min = ${num?.min ?? null}, max = ${num?.max ?? null}, code = ${num?.code ?? null},
              instrument_code = ${num?.instrumentCode ?? null}, item_code = ${q.itemCode ?? null},
              group_layout = ${q.groupLayout ?? null}, deleted_at = null
            where id = ${q.id}`;
          keptQuestions.add(q.id);
        } else {
          const [row] = await tx`
            insert into questions
              (template_id, stage_id, position, text, photo_slots, group_key, row_label, column_label,
               kind, unit, decimals, min, max, code, instrument_code, item_code, group_layout)
            values
              (${id}, ${stageId}, ${position}, ${q.text}, ${JSON.stringify(q.photoSlots)}::jsonb,
               ${q.groupKey}, ${q.rowLabel}, ${q.columnLabel}, ${q.kind},
               ${num?.unit ?? null}, ${num?.decimals ?? null}, ${num?.min ?? null}, ${num?.max ?? null},
               ${num?.code ?? null}, ${num?.instrumentCode ?? null}, ${q.itemCode ?? null}, ${q.groupLayout ?? null})
            returning id`;
          keptQuestions.add(row.id);
        }
        position += 1;
      }
    }

    const retired = [...questionIds].filter((qid) => !keptQuestions.has(qid));
    if (retired.length > 0) {
      await tx`
        update questions set deleted_at = coalesce(deleted_at, now())
        where id = any(${tx.array(retired, "uuid")})`;
    }
    const droppedStages = [...stageIds].filter((sid) => !keptStages.has(sid));
    if (droppedStages.length > 0) {
      await tx`delete from checklist_stages where id = any(${tx.array(droppedStages, "uuid")})`;
    }
    return template.id as string;
  });
  return saved ? await findTemplate(saved) : null;
}

/** Orders that will pick up an edit of this checklist: not yet inspected. */
export async function listOrdensUsingTemplate(id: string): Promise<{ id: string; numero: number }[]> {
  const sql = db();
  return await sql`
    select o.id, o.numero
    from ordens_servico o
    where o.checklist_template_id = ${id}
      and o.status in ('aberta', 'atribuida', 'em_inspecao')
      and not exists (
        select 1 from checklist_responses r
        where r.ordem_servico_id = o.id and r.completed_at is not null
      )
    order by o.numero`;
}

/** Deletes a template (questions cascade). Returns false if it didn't exist. */
export async function deleteTemplate(id: string): Promise<boolean> {
  const sql = db();
  const deleted = await sql`delete from checklist_templates where id = ${id} returning id`;
  return deleted.length > 0;
}
