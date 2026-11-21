import { parseJsonColumnDeep } from "../../platform/json-column";
import type { SignatureDrawing } from "@inspev/schema";
import { db } from "../../platform/db";
import type { Inspector, InspectorWithAccess, NewInspector, UpdateInspector } from "@inspev/schema";

/**
 * Data-access layer for inspectors. Columns are aliased to camelCase so rows
 * line up with the Inspector Zod schema with no mapping step. CPF is
 * required/unique — the dedup key.
 *
 * Reads return `InspectorWithAccess`: the device-pairing state (none/pending/
 * active/revoked) is derived inline from enrollment_codes/device_tokens so the
 * web directory can show each inspector's access at a glance.
 */

const INSPECTOR_COLUMNS = `
  id,
  name,
  cpf,
  email,
  is_responsavel_tecnico as "isResponsavelTecnico",
  (signature is not null) as "hasSignature",
  created_at  as "createdAt",
  updated_at  as "updatedAt"`;

const INSPECTOR_COLUMNS_Q = `
  i.id,
  i.name,
  i.cpf,
  i.email,
  i.is_responsavel_tecnico as "isResponsavelTecnico",
  (i.signature is not null) as "hasSignature",
  i.created_at as "createdAt",
  i.updated_at as "updatedAt"`;

// Correlated access state for a row aliased `i`. Active token wins; else a
// still-valid unused QR is "pending"; else a past revocation/expiry is "revoked".
const ACCESS_COLUMNS = `
  at.expires_at   as "deviceExpiresAt",
  at.last_seen_at as "deviceLastSeenAt",
  at.created_at   as "devicePairedAt",
  case
    when at.id is not null then 'active'
    when exists (
      select 1 from enrollment_codes e
      where e.inspector_id = i.id and e.used_at is null and e.expires_at > now()
    ) then 'pending'
    when exists (
      select 1 from device_tokens d where d.inspector_id = i.id and d.revoked_at is not null
    ) then 'revoked'
    else 'none'
  end as "accessStatus"`;

const ACCESS_JOIN = `
  left join lateral (
    select id, expires_at, last_seen_at, created_at from device_tokens d
    where d.inspector_id = i.id and d.revoked_at is null and d.expires_at > now()
    order by d.created_at desc limit 1
  ) at on true`;

export async function listInspectors(): Promise<InspectorWithAccess[]> {
  const sql = db();
  return await sql`
    select ${sql.unsafe(INSPECTOR_COLUMNS_Q)}, ${sql.unsafe(ACCESS_COLUMNS)}
    from inspectors i
    ${sql.unsafe(ACCESS_JOIN)}
    order by i.name asc`;
}

export async function findInspector(id: string): Promise<InspectorWithAccess | null> {
  const sql = db();
  const [inspector] = await sql`
    select ${sql.unsafe(INSPECTOR_COLUMNS_Q)}, ${sql.unsafe(ACCESS_COLUMNS)}
    from inspectors i
    ${sql.unsafe(ACCESS_JOIN)}
    where i.id = ${id}`;
  return inspector ?? null;
}

export async function insertInspector(input: NewInspector): Promise<Inspector> {
  const sql = db();
  const [inspector] = await sql`
    insert into inspectors (name, cpf, email, is_responsavel_tecnico)
    values (${input.name}, ${input.cpf}, ${input.email ?? null}, ${input.isResponsavelTecnico ?? false})
    returning ${sql.unsafe(INSPECTOR_COLUMNS)}`;
  return inspector;
}

/** Updates all editable fields. Returns null if the inspector doesn't exist. */
export async function updateInspector(
  id: string,
  input: UpdateInspector,
): Promise<Inspector | null> {
  const sql = db();
  const [inspector] = await sql`
    update inspectors
    set name = ${input.name},
        cpf = ${input.cpf},
        email = ${input.email ?? null},
        is_responsavel_tecnico = ${input.isResponsavelTecnico ?? false},
        updated_at = now()
    where id = ${id}
    returning ${sql.unsafe(INSPECTOR_COLUMNS)}`;
  return inspector ?? null;
}

/** Deletes an inspector. Returns false if it didn't exist. */
export async function deleteInspector(id: string): Promise<boolean> {
  const sql = db();
  const deleted = await sql`delete from inspectors where id = ${id} returning id`;
  return deleted.length > 0;
}

/** The signature on file for an inspector (drawn or uploaded by the admin), if any. */
export async function findInspectorSignatureOnFile(id: string): Promise<SignatureDrawing | null> {
  const [row] = await db()`select signature from inspectors where id = ${id}`;
  return parseJsonColumnDeep<SignatureDrawing | null>(row?.signature, null);
}

export async function setInspectorSignature(id: string, sig: SignatureDrawing | null): Promise<boolean> {
  const rows = await db()`
    update inspectors set signature = ${sig ? JSON.stringify(sig) : null}::jsonb, updated_at = now()
    where id = ${id} returning id`;
  return rows.length > 0;
}
