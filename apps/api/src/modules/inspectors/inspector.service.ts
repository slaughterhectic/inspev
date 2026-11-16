import { ConflictError, NotFoundError } from "../../platform/http";
import type {
  Inspector,
  InspectorWithAccess,
  NewInspector,
  UpdateInspector,
} from "@inspec/schema";
import * as repo from "./inspector.repo";

/**
 * Business logic for the inspector directory. Inputs are already validated by
 * the route's zod-validator, so this layer covers existence checks and turns the
 * unique-constraint violation (cpf/email) into a friendly 409.
 */

function pgCode(e: unknown): string | undefined {
  const err = e as { errno?: string; code?: string };
  return err?.errno ?? err?.code;
}

/** Maps a unique-violation to the PT-BR label of the field that clashed. */
function duplicateField(e: unknown): string {
  const constraint = (e as { constraint?: string; constraint_name?: string });
  const name = constraint.constraint ?? constraint.constraint_name ?? "";
  if (name.includes("cpf")) return "CPF";
  if (name.includes("email")) return "e-mail";
  return "dado";
}

function rethrowUnique(e: unknown): never {
  if (pgCode(e) === "23505") {
    throw new ConflictError(`Já existe um inspetor com este ${duplicateField(e)}.`);
  }
  throw e;
}

export function listInspectors(): Promise<InspectorWithAccess[]> {
  return repo.listInspectors();
}

export async function getInspector(id: string): Promise<InspectorWithAccess> {
  const inspector = await repo.findInspector(id);
  if (!inspector) throw new NotFoundError("Inspector");
  return inspector;
}

export async function createInspector(input: NewInspector): Promise<Inspector> {
  try {
    return await repo.insertInspector(input);
  } catch (e) {
    rethrowUnique(e);
  }
}

export async function updateInspector(id: string, input: UpdateInspector): Promise<Inspector> {
  let updated: Inspector | null;
  try {
    updated = await repo.updateInspector(id, input);
  } catch (e) {
    rethrowUnique(e);
  }
  if (!updated) throw new NotFoundError("Inspector");
  return updated;
}

export async function deleteInspector(id: string): Promise<void> {
  const deleted = await repo.deleteInspector(id);
  if (!deleted) throw new NotFoundError("Inspector");
}
