import { NotFoundError } from "../../platform/http";
import type { NewNonConformity, NonConformity, UpdateNonConformity } from "@inspev/schema";
import * as repo from "./nonconformity.repo";

export const listAll = repo.listAll;

export async function getNonConformity(id: string): Promise<NonConformity> {
  const row = await repo.findNonConformity(id);
  if (!row) throw new NotFoundError("Non-conformity");
  return row;
}

export const createNonConformity = repo.insert;

export async function updateNonConformity(id: string, input: UpdateNonConformity): Promise<NonConformity> {
  const updated = await repo.update(id, input);
  if (!updated) throw new NotFoundError("Non-conformity");
  return updated;
}
