import { db } from "../../platform/db";
import type { SQL } from "bun";
import type {
  ChecklistStage,
  ChecklistTemplate,
  ChecklistTemplateSummary,
  NewChecklistTemplate,
  Question,
  UpdateChecklistTemplate,
} from "@inspec/schema";

/**
 * Data-access layer for checklist templates. Every query selects columns with
 * camelCase aliases so the returned rows line up with the Zod domain schemas
 * without a separate mapping step. Because there is no ORM enforcing this
 * alignment, `checklist.repo.test.ts` parses sample rows through the schemas.
 */

const TEMPLATE_COLUMNS = `
  id,
  name,
  description,
  service_type as "serviceType",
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
  photo_required  as "photoRequired",
  kind,
  unit,
  decimals,
  num_min         as "min",
  num_max         as "max",
  code`;

const STAGE_COLUMNS = `
  id,
  template_id as "templateId",
  position,
  name`;

type TemplateRow = Omit<ChecklistTemplate, "stages" | "questions">;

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

  const questions: Question[] = await sql`
    select ${sql.unsafe(QUESTION_COLUMNS)}
    from questions
    where template_id = ${id}
    order by position asc`;

  return { ...template, stages, questions };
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
      // Numeric config only exists on the 'numerico' variant; conformity
      // questions store nulls for those columns.
      const num = q.kind === "numerico" ? q : null;
      const [row] = await tx`
        insert into questions
          (template_id, stage_id, position, text, photo_required, kind, unit, decimals, num_min, num_max, code)
        values
          (${templateId}, ${stageRow.id}, ${position}, ${q.text}, ${q.photoRequired}, ${q.kind},
           ${num?.unit ?? null}, ${num?.decimals ?? null}, ${num?.min ?? null}, ${num?.max ?? null}, ${num?.code ?? null})
        returning ${tx.unsafe(QUESTION_COLUMNS)}`;
      questions.push(row);
      position += 1;
    }
  }
  return { stages, questions };
}

export async function insertTemplate(input: NewChecklistTemplate): Promise<ChecklistTemplate> {
  const sql = db();
  return await sql.begin(async (tx: SQL) => {
    const [template] = await tx`
      insert into checklist_templates (name, description, service_type, is_active)
      values (${input.name}, ${input.description ?? null}, ${input.serviceType ?? null}, ${input.isActive ?? true})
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
          is_active = ${input.isActive ?? true}
      where id = ${id}
      returning ${tx.unsafe(TEMPLATE_COLUMNS)}`;
    if (!template) return null;

    await tx`delete from questions where template_id = ${id}`;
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
