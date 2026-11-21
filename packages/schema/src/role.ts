import { z } from "zod";
import { Id, Timestamp } from "./common";
import { Permission } from "./permission";

/**
 * A role/persona is a data row, not a hardcoded enum — an admin can rename a
 * seeded role or create a new one (e.g. "Supervisor de qualidade") from the web
 * "Access control" screen without a deploy. `isSystem` just marks the four
 * seeded starting roles so the UI can nudge against deleting them outright;
 * it does not otherwise special-case their behavior.
 */
export const Role = z.object({
  id: Id,
  name: z.string().min(1).max(100),
  isSystem: z.boolean(),
  permissions: z.array(Permission),
  createdAt: Timestamp,
  updatedAt: Timestamp,
});
export type Role = z.infer<typeof Role>;

export const NewRole = z.object({
  name: z.string().trim().min(1, "Informe o nome do perfil").max(100, "Nome muito longo"),
  permissions: z.array(Permission).default([]),
});
export type NewRole = z.infer<typeof NewRole>;

export const UpdateRole = NewRole;
export type UpdateRole = z.infer<typeof UpdateRole>;

/** The four starting personas, seeded as ordinary (non-deletable-by-accident) rows. */
export const SEED_ROLES: { name: string; permissions: Permission[] }[] = [
  {
    name: "Administrador",
    permissions: [
      "templates.view",
      "templates.edit",
      "os.view",
      "os.create",
      "os.assign",
      "responses.view",
      "laudos.view",
      "laudos.edit",
      "certificates.view",
      "certificates.issue",
      "nonconformities.view",
      "nonconformities.resolve",
      "inspectors.manage",
      "instruments.manage",
      "users.manage",
      "roles.manage",
    ],
  },
  {
    name: "Recepção",
    permissions: ["os.view", "os.create", "os.assign", "responses.view", "laudos.view", "laudos.edit"],
  },
  {
    name: "Qualidade",
    permissions: [
      "os.view",
      "responses.view",
      "laudos.view",
      "certificates.view",
      "nonconformities.view",
      "nonconformities.resolve",
    ],
  },
  {
    name: "Inspetor",
    permissions: ["os.view", "os.claim", "responses.view", "templates.view"],
  },
];
