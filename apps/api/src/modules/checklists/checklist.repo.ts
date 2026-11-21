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
  item_code       as "itemCode"`;

const STAGE_COLUMNS = `
  id,
  template_id as "templateId",
  position,
  name`;

export async function listTemplates(): Promise<ChecklistTemplateSummary[]> {
  const sql = db();
  return await sql`
    select ${sql.unsafe(TEMPLATE_COLUMNS)},
      (select count(*)::int from questions q where q.template_id = checklist_templates.id) as "questionCount"
    from checklist_templates
    order by created_at desc`;
}

export async function findTemplate(id: string): Promise<ChecklistTemplate | null> {
  const sql = db();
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
           kind, unit, decimals, min, max, code, instrument_code, item_code)
        values
          (${templateId}, ${stageRow.id}, ${position}, ${q.text}, ${JSON.stringify(q.photoSlots)}::jsonb,
           ${q.groupKey}, ${q.rowLabel}, ${q.columnLabel}, ${q.kind},
           ${num?.unit ?? null}, ${num?.decimals ?? null}, ${num?.min ?? null}, ${num?.max ?? null},
           ${num?.code ?? null}, ${num?.instrumentCode ?? null}, ${q.itemCode ?? null})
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
 * Replaces a template's editable fields and its entire stage/question set.
 * Returns null if the template doesn't exist. Stages and questions are deleted
 * and re-inserted (neither has a stable identity in the authoring UI); the
 * `bump_template_version` trigger advances the content version on the UPDATE.
 *
 * A question that already has at least one answer is **kept**, not deleted —
 * deleting it would violate `answers.question_id`'s foreign key (Postgres
 * correctly refuses: "still referenced from table answers") and the UPDATE
 * would fail outright for any template that has ever been used in the field.
 * It's detached from its stage instead (`checklist_stages`' delete cascades
 * `stage_id` to null via `on delete set null`), so it drops out of the
 * editable stage list but stays resolvable by id — which matters for any
 * response that predates template snapshotting (see
 * `response.repo.findTemplateSnapshot`) and has no snapshot of its own to
 * fall back on. Only genuinely unanswered questions are freely deleted, so
 * the common "still iterating, nobody's used it yet" edit stays a clean
 * delete-and-replace.
 */
export async function updateTemplate(
  id: string,
  input: UpdateChecklistTemplate,
): Promise<ChecklistTemplate | null> {
  return await db().begin(async (tx: SQL) => {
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

    await tx`
      delete from questions
      where template_id = ${id}
        and id not in (select distinct question_id from answers)`;
    await tx`delete from checklist_stages where template_id = ${id}`;

    const { stages, questions } = await insertStages(tx, id, input);
    return { ...template, stages, questions };
  });
}

/** Deletes a template (questions cascade). Returns false if it didn't exist. */
export async function deleteTemplate(id: string): Promise<boolean> {
  const sql = db();
  const deleted = await sql`delete from checklist_templates where id = ${id} returning id`;
  return deleted.length > 0;
}
