import { z } from "zod";

/**
 * Fixed, code-defined catalog of fine-grained capabilities. This list grows with
 * the codebase (a new module adds its own keys here) but is never hand-edited by
 * an admin — what an admin *can* edit is which `roles` have which of these keys
 * (see role.ts). Every API route checks a permission key via middleware, never a
 * role name directly, so a newly created persona is first-class, not a reskin.
 */
export const PERMISSIONS = [
  "templates.view",
  "templates.edit",
  "os.view",
  "os.create",
  "os.assign",
  "os.claim",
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
] as const;

export const Permission = z.enum(PERMISSIONS);
export type Permission = z.infer<typeof Permission>;

export const PERMISSION_LABELS: Record<Permission, string> = {
  "templates.view": "Ver checklists",
  "templates.edit": "Editar checklists",
  "os.view": "Ver ordens de serviço",
  "os.create": "Abrir ordens de serviço",
  "os.assign": "Atribuir ordens de serviço",
  "os.claim": "Assumir ordem via QR (inspetor)",
  "responses.view": "Ver inspeções preenchidas",
  "laudos.view": "Ver laudos",
  "laudos.edit": "Editar laudos",
  "certificates.view": "Ver certificados",
  "certificates.issue": "Emitir certificados",
  "nonconformities.view": "Ver não conformidades",
  "nonconformities.resolve": "Resolver não conformidades",
  "inspectors.manage": "Gerenciar inspetores",
  "instruments.manage": "Gerenciar instrumentos",
  "users.manage": "Gerenciar usuários",
  "roles.manage": "Gerenciar perfis de acesso",
};

/** Permission groups, purely for organizing the "Access control" admin screen. */
export const PERMISSION_GROUPS: { label: string; permissions: Permission[] }[] = [
  { label: "Checklists", permissions: ["templates.view", "templates.edit"] },
  { label: "Ordens de serviço", permissions: ["os.view", "os.create", "os.assign", "os.claim"] },
  { label: "Inspeções", permissions: ["responses.view"] },
  { label: "Laudos e certificados", permissions: ["laudos.view", "laudos.edit", "certificates.view", "certificates.issue"] },
  { label: "Qualidade", permissions: ["nonconformities.view", "nonconformities.resolve"] },
  { label: "Cadastros", permissions: ["inspectors.manage", "instruments.manage"] },
  { label: "Administração", permissions: ["users.manage", "roles.manage"] },
];
