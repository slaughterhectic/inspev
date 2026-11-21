import { db } from "../../platform/db";
import { parseJsonColumn } from "../../platform/json-column";
import type { Role, Permission } from "@inspev/schema";

const COLUMNS = `
  id, name, is_system as "isSystem", permissions,
  created_at as "createdAt", updated_at as "updatedAt"`;

type Row = Omit<Role, "permissions"> & { permissions: unknown };

function toRole(row: Row): Role {
  return { ...row, permissions: parseJsonColumn<Permission[]>(row.permissions, []) };
}

export async function listRoles(): Promise<Role[]> {
  const sql = db();
  const rows = await sql`select ${sql.unsafe(COLUMNS)} from roles order by name`;
  return rows.map(toRole);
}

export async function findRole(id: string): Promise<Role | null> {
  const sql = db();
  const [row] = await sql`select ${sql.unsafe(COLUMNS)} from roles where id = ${id}`;
  return row ? toRole(row) : null;
}

export async function findRoleByName(name: string): Promise<Role | null> {
  const sql = db();
  const [row] = await sql`select ${sql.unsafe(COLUMNS)} from roles where name = ${name}`;
  return row ? toRole(row) : null;
}

export async function insertRole(name: string, permissions: Permission[]): Promise<Role> {
  const sql = db();
  const [row] = await sql`
    insert into roles (name, permissions) values (${name}, ${JSON.stringify(permissions)}::jsonb)
    returning ${sql.unsafe(COLUMNS)}`;
  return toRole(row);
}

export async function updateRole(id: string, name: string, permissions: Permission[]): Promise<Role | null> {
  const sql = db();
  const [row] = await sql`
    update roles set name = ${name}, permissions = ${JSON.stringify(permissions)}::jsonb
    where id = ${id}
    returning ${sql.unsafe(COLUMNS)}`;
  return row ? toRole(row) : null;
}

export async function deleteRole(id: string): Promise<boolean> {
  const sql = db();
  const rows = await sql`delete from roles where id = ${id} and is_system = false returning id`;
  return rows.length > 0;
}

export async function markSystem(name: string): Promise<void> {
  const sql = db();
  await sql`update roles set is_system = true where name = ${name}`;
}

/**
 * How many *active* users would still hold `permission` (via any role),
 * optionally excluding one role or one user from the count — used to guard
 * against an edit that would leave nobody able to manage access at all
 * (see roles.service.ts / users.service.ts).
 */
export async function countActiveUsersWithPermission(
  permission: Permission,
  opts: { excludeUserId?: string; excludeRoleId?: string } = {},
): Promise<number> {
  const sql = db();
  const [row] = await sql`
    select count(*)::int as count
    from users u
    join roles r on r.id = u.role_id
    where u.is_active = true
      -- permissions is stored as a JSON-encoded *string* by insertRole/updateRole
      -- (Bun binds the stringified array as a jsonb string), so a plain @> on
      -- the column never matched; unwrap the string form before testing.
      and (case when jsonb_typeof(r.permissions) = 'string' then (r.permissions #>> '{}')::jsonb
                else r.permissions end) ? ${permission}
      and (${opts.excludeUserId ?? null}::uuid is null or u.id != ${opts.excludeUserId ?? null}::uuid)
      and (${opts.excludeRoleId ?? null}::uuid is null or u.role_id != ${opts.excludeRoleId ?? null}::uuid)`;
  return row.count;
}
