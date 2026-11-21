import { ConflictError, NotFoundError } from "../../platform/http";
import type {
  ChecklistLibraryEntry,
  ChecklistTemplate,
  NewChecklistTemplate,
  UpdateChecklistTemplate,
} from "@inspev/schema";
import * as repo from "./checklist.repo";
import { LIBRARY, findLibraryTemplate, type LibraryTemplate } from "./library";

/**
 * Business logic for checklist templates. Inputs are already validated by the
 * route's zod-validator, so the service focuses on orchestration and invariants.
 */

export function listTemplates() {
  return repo.listTemplates();
}

export async function getTemplate(id: string): Promise<ChecklistTemplate> {
  const template = await repo.findTemplate(id);
  if (!template) throw new NotFoundError("Checklist template");
  return template;
}

export function createTemplate(input: NewChecklistTemplate): Promise<ChecklistTemplate> {
  return repo.insertTemplate(input);
}

export async function updateTemplate(
  id: string,
  input: UpdateChecklistTemplate,
): Promise<ChecklistTemplate> {
  const updated = await repo.updateTemplate(id, input);
  if (!updated) throw new NotFoundError("Checklist template");
  return updated;
}

export async function deleteTemplate(id: string): Promise<void> {
  const deleted = await repo.deleteTemplate(id);
  if (!deleted) throw new NotFoundError("Checklist template");
}

// ---- Built-in template library (regulatory forms) ----

function libraryEntry(t: LibraryTemplate, importedForms: Set<string>): ChecklistLibraryEntry {
  const questions = t.template.stages.flatMap((s) => s.questions);
  return {
    key: t.key,
    family: t.family,
    name: t.template.name,
    sourceForm: t.template.sourceForm ?? "",
    serviceType: t.template.serviceType ?? "outro",
    description: t.template.description ?? "",
    stageCount: t.template.stages.length,
    questionCount: questions.length,
    numericCount: questions.filter((q) => q.kind === "numerico").length,
    imported: importedForms.has(libraryId(t.template.name, t.template.sourceForm)),
  };
}

/** Identity of a library form among existing templates: same name *and* source form. */
const libraryId = (name: string, sourceForm: string | null | undefined) => `${name}|${sourceForm ?? ""}`;

async function importedSourceForms(): Promise<Set<string>> {
  const existing = await repo.listTemplates();
  return new Set(existing.map((t) => libraryId(t.name, t.sourceForm)));
}

export async function listLibrary(): Promise<ChecklistLibraryEntry[]> {
  const imported = await importedSourceForms();
  return LIBRARY.map((t) => libraryEntry(t, imported));
}

/** Creates a checklist from a library form. A form already imported (same name + `sourceForm`) is a conflict. */
export async function importFromLibrary(key: string): Promise<ChecklistTemplate> {
  const entry = findLibraryTemplate(key);
  if (!entry) throw new NotFoundError("Library template");
  if ((await importedSourceForms()).has(libraryId(entry.template.name, entry.template.sourceForm))) {
    throw new ConflictError(`"${entry.template.sourceForm}" já foi importado.`);
  }
  return repo.insertTemplate(entry.template);
}

/** Imports every library form not yet present; returns how many were created. */
export async function importAllFromLibrary(): Promise<{ created: number }> {
  const imported = await importedSourceForms();
  let created = 0;
  for (const t of LIBRARY) {
    if (imported.has(libraryId(t.template.name, t.template.sourceForm))) continue;
    await repo.insertTemplate(t.template);
    created += 1;
  }
  return { created };
}

/**
 * Boot-time seed: a database with no checklists at all gets the whole library,
 * so a fresh install is usable immediately. Never touches a database that
 * already has templates (an admin may have deliberately deleted some).
 */
export async function ensureLibrarySeeded(): Promise<void> {
  if ((await repo.listTemplates()).length > 0) return;
  const { created } = await importAllFromLibrary();
  console.log(`[seed] imported ${created} checklist templates from the regulatory library`);
}
