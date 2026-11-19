import { NotFoundError } from "../../platform/http";
import type {
  ChecklistTemplate,
  NewChecklistTemplate,
  UpdateChecklistTemplate,
} from "@inspev/schema";
import * as repo from "./checklist.repo";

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
