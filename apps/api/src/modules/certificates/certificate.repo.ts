import { db } from "../../platform/db";
import type { Certificate, CertificateSummary, CertificateType } from "@inspev/schema";

const COLUMNS = `
  id, ordem_servico_id as "ordemServicoId", tipo, numero, status,
  emitido_em as "emitidoEm", valido_ate as "validoAte", pdf_path as "pdfPath",
  responsavel_tecnico_id as "responsavelTecnicoId",
  created_at as "createdAt", updated_at as "updatedAt"`;

const SEQUENCE_BY_TYPE: Record<CertificateType, string> = {
  csv: "certificate_numero_csv_seq",
  civ: "certificate_numero_civ_seq",
  cipp: "certificate_numero_cipp_seq",
};

export async function listForOs(ordemServicoId: string): Promise<Certificate[]> {
  const sql = db();
  return await sql`
    select ${sql.unsafe(COLUMNS)} from certificates
    where ordem_servico_id = ${ordemServicoId} order by created_at desc`;
}

export async function listAll(): Promise<CertificateSummary[]> {
  const sql = db();
  return await sql`
    select c.id, c.ordem_servico_id as "ordemServicoId", c.tipo, c.numero, c.status,
      c.emitido_em as "emitidoEm", c.valido_ate as "validoAte", c.pdf_path as "pdfPath",
      c.responsavel_tecnico_id as "responsavelTecnicoId",
      c.created_at as "createdAt", c.updated_at as "updatedAt",
      o.numero as "ordemServicoNumero", o.veiculo_placa as "veiculoPlaca", o.veiculo_chassi as "veiculoChassi",
      i.name as "responsavelTecnicoNome"
    from certificates c
    join ordens_servico o on o.id = c.ordem_servico_id
    left join inspectors i on i.id = c.responsavel_tecnico_id
    order by c.created_at desc`;
}

export async function findCertificate(id: string): Promise<Certificate | null> {
  const sql = db();
  const [row] = await sql`select ${sql.unsafe(COLUMNS)} from certificates where id = ${id}`;
  return row ?? null;
}

/** Issues a certificate, pulling the next number from that type's own sequence
 * (CSV/CIV/CIPP never share a numbering line, per the regulation brief). */
export async function insertCertificate(input: {
  ordemServicoId: string;
  tipo: CertificateType;
  validoAte: Date | null;
  responsavelTecnicoId: string | null;
}): Promise<Certificate> {
  const sql = db();
  // The sequence name comes from our own fixed lookup table (never user input),
  // so it's safe to splice directly — nextval() takes a regclass, not a bind param.
  const seq = SEQUENCE_BY_TYPE[input.tipo];
  const [row] = await sql`
    insert into certificates (ordem_servico_id, tipo, numero, status, emitido_em, valido_ate, responsavel_tecnico_id)
    values (${input.ordemServicoId}, ${input.tipo}, ${sql.unsafe(`nextval('${seq}')`)}, 'ativo', now(), ${input.validoAte}, ${input.responsavelTecnicoId})
    returning ${sql.unsafe(COLUMNS)}`;
  return row;
}

export async function setPdfPath(id: string, pdfPath: string): Promise<void> {
  const sql = db();
  await sql`update certificates set pdf_path = ${pdfPath}, updated_at = now() where id = ${id}`;
}

/** Cancels a certificate — its number stays reserved, never reused. */
export async function cancel(id: string): Promise<Certificate | null> {
  const sql = db();
  const [row] = await sql`
    update certificates set status = 'cancelado', updated_at = now()
    where id = ${id} returning ${sql.unsafe(COLUMNS)}`;
  return row ?? null;
}
