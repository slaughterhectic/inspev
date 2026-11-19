import { db } from "../../platform/db";
import type { Instrument, NewInstrument } from "@inspev/schema";

const COLUMNS = `id, codigo, nome, tipo, created_at as "createdAt", updated_at as "updatedAt"`;

export async function listInstruments(): Promise<Instrument[]> {
  const sql = db();
  return await sql`select ${sql.unsafe(COLUMNS)} from instruments order by codigo`;
}

export async function findInstrument(id: string): Promise<Instrument | null> {
  const sql = db();
  const [row] = await sql`select ${sql.unsafe(COLUMNS)} from instruments where id = ${id}`;
  return row ?? null;
}

export async function insertInstrument(input: NewInstrument): Promise<Instrument> {
  const sql = db();
  const [row] = await sql`
    insert into instruments (codigo, nome, tipo) values (${input.codigo}, ${input.nome}, ${input.tipo ?? null})
    returning ${sql.unsafe(COLUMNS)}`;
  return row;
}

export async function updateInstrument(id: string, input: NewInstrument): Promise<Instrument | null> {
  const sql = db();
  const [row] = await sql`
    update instruments set codigo = ${input.codigo}, nome = ${input.nome}, tipo = ${input.tipo ?? null}, updated_at = now()
    where id = ${id}
    returning ${sql.unsafe(COLUMNS)}`;
  return row ?? null;
}

export async function deleteInstrument(id: string): Promise<boolean> {
  const sql = db();
  const rows = await sql`delete from instruments where id = ${id} returning id`;
  return rows.length > 0;
}
