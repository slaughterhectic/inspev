import { db } from "../../platform/db";
import { hashSecret } from "../../platform/tokens";
import { parseJsonColumn } from "../../platform/json-column";
import type { SessionUser } from "../../platform/session";
import type { User, Permission } from "@inspev/schema";

const USER_COLUMNS = `
  u.id, u.name, u.email, u.role_id as "roleId", r.name as "roleName",
  u.inspector_id as "inspectorId", u.is_active as "isActive",
  u.created_at as "createdAt", u.updated_at as "updatedAt", u.last_login_at as "lastLoginAt"`;

type UserRow = User;

export async function listUsers(): Promise<User[]> {
  const sql = db();
  return await sql`
    select ${sql.unsafe(USER_COLUMNS)} from users u join roles r on r.id = u.role_id order by u.name`;
}

export async function findUser(id: string): Promise<User | null> {
  const sql = db();
  const [row] = await sql`
    select ${sql.unsafe(USER_COLUMNS)} from users u join roles r on r.id = u.role_id where u.id = ${id}`;
  return row ?? null;
}

export async function findUserByEmail(
  email: string,
): Promise<(User & { passwordHash: string }) | null> {
  const sql = db();
  const [row] = await sql`
    select ${sql.unsafe(USER_COLUMNS)}, u.password_hash as "passwordHash"
    from users u join roles r on r.id = u.role_id where u.email = ${email}`;
  return row ?? null;
}

export async function countUsers(): Promise<number> {
  const sql = db();
  const [row] = await sql`select count(*)::int as count from users`;
  return row.count;
}

export async function insertUser(input: {
  name: string;
  email: string;
  passwordHash: string;
  roleId: string;
  inspectorId: string | null;
}): Promise<User> {
  const sql = db();
  const [row] = await sql`
    insert into users (name, email, password_hash, role_id, inspector_id)
    values (${input.name}, ${input.email}, ${input.passwordHash}, ${input.roleId}, ${input.inspectorId})
    returning id`;
  return (await findUser(row.id))!;
}

export async function updateUser(
  id: string,
  input: { name: string; email: string; roleId: string; inspectorId: string | null; isActive: boolean; passwordHash?: string },
): Promise<User | null> {
  const sql = db();
  if (input.passwordHash) {
    await sql`
      update users set name = ${input.name}, email = ${input.email}, role_id = ${input.roleId},
        inspector_id = ${input.inspectorId}, is_active = ${input.isActive},
        password_hash = ${input.passwordHash}, updated_at = now()
      where id = ${id}`;
  } else {
    await sql`
      update users set name = ${input.name}, email = ${input.email}, role_id = ${input.roleId},
        inspector_id = ${input.inspectorId}, is_active = ${input.isActive}, updated_at = now()
      where id = ${id}`;
  }
  return findUser(id);
}

export async function deleteUser(id: string): Promise<boolean> {
  const sql = db();
  const rows = await sql`delete from users where id = ${id} returning id`;
  return rows.length > 0;
}

export async function touchLastLogin(id: string): Promise<void> {
  const sql = db();
  await sql`update users set last_login_at = now() where id = ${id}`;
}

// ---- Sessions ----

export async function createSession(userId: string, token: string, expiresAt: Date): Promise<void> {
  const sql = db();
  await sql`
    insert into user_sessions (token_hash, user_id, expires_at)
    values (${hashSecret(token)}, ${userId}, ${expiresAt})`;
}

export async function deleteSession(token: string): Promise<void> {
  const sql = db();
  await sql`delete from user_sessions where token_hash = ${hashSecret(token)}`;
}

/** Validates a session token and resolves the user's current permission set. */
export async function getSession(token: string): Promise<SessionUser | null> {
  const sql = db();
  const [row] = await sql`
    select
      u.id, u.name, u.email, u.role_id as "roleId", r.name as "roleName",
      u.inspector_id as "inspectorId", r.permissions,
      u.is_active as "isActive"
    from user_sessions s
    join users u on u.id = s.user_id
    join roles r on r.id = u.role_id
    where s.token_hash = ${hashSecret(token)} and s.expires_at > now()`;
  if (!row || !row.isActive) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    roleId: row.roleId,
    roleName: row.roleName,
    inspectorId: row.inspectorId,
    permissions: parseJsonColumn<Permission[]>(row.permissions, []),
  };
}
