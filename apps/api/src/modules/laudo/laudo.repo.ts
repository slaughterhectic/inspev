import { db } from "../../platform/db";
import type { SQL } from "bun";
import type { OrdemServicoLaudo, UpsertOrdemServicoLaudo } from "@inspec/schema";

/**
 * Data access for the per-OS laudo row (blocos A/C/D) plus the couple of joins
 * the assembly needs: which response fulfils an OS, and the code→question map of
 * a template's numeric questions. The A/R/NA grid and the measured numbers live
 * in the responses/questions tables — this module only reads them.
 */

const LAUDO_COLUMNS = `
  id,
  ordem_servico_id       as "ordemServicoId",
  proprietario_nome      as "proprietarioNome",
  proprietario_documento as "proprietarioDocumento",
  chassi,
  renavam,
  marca_modelo           as "marcaModelo",
  ano_fabricacao         as "anoFabricacao",
  ano_modelo             as "anoModelo",
  cor,
  especie_tipo           as "especieTipo",
  combustivel,
  potencia_cilindrada    as "potenciaCilindrada",
  num_lugares            as "numLugares",
  carroceria,
  qtd_eixos              as "qtdEixos",
  qtd_rodas              as "qtdRodas",
  tara_kg                as "taraKg",
  pbt_kg                 as "pbtKg",
  cmt_kg                 as "cmtKg",
  ambiente_temperatura   as "ambienteTemperatura",
  ambiente_umidade       as "ambienteUmidade",
  horarios,
  resultado,
  numero_certificado     as "numeroCertificado",
  data_emissao           as "dataEmissao",
  data_validade          as "dataValidade",
  responsavel_tecnico_id as "responsavelTecnicoId",
  created_at             as "createdAt",
  updated_at             as "updatedAt"`;

export async function findLaudoByOs(osId: string): Promise<OrdemServicoLaudo | null> {
  const sql = db();
  const [row] = await sql`
    select ${sql.unsafe(LAUDO_COLUMNS)} from ordem_servico_laudo where ordem_servico_id = ${osId}`;
  return row ?? null;
}

/**
 * Insert or update the laudo row for an OS (1:1 via the unique ordem_servico_id).
 * All bloco A/C/D fields are optional and overwritten, so the web can save the
 * form progressively.
 */
export async function upsertLaudoByOs(
  osId: string,
  input: UpsertOrdemServicoLaudo,
): Promise<OrdemServicoLaudo> {
  const sql = db();
  const horarios = JSON.stringify(input.horarios ?? {});
  const [row] = await sql`
    insert into ordem_servico_laudo (
      ordem_servico_id, proprietario_nome, proprietario_documento, chassi, renavam,
      marca_modelo, ano_fabricacao, ano_modelo, cor, especie_tipo, combustivel,
      potencia_cilindrada, num_lugares, carroceria, qtd_eixos, qtd_rodas,
      tara_kg, pbt_kg, cmt_kg, ambiente_temperatura, ambiente_umidade, horarios,
      resultado, numero_certificado, data_emissao, data_validade, responsavel_tecnico_id
    ) values (
      ${osId}, ${input.proprietarioNome ?? null}, ${input.proprietarioDocumento ?? null},
      ${input.chassi ?? null}, ${input.renavam ?? null}, ${input.marcaModelo ?? null},
      ${input.anoFabricacao ?? null}, ${input.anoModelo ?? null}, ${input.cor ?? null},
      ${input.especieTipo ?? null}, ${input.combustivel ?? null}, ${input.potenciaCilindrada ?? null},
      ${input.numLugares ?? null}, ${input.carroceria ?? null}, ${input.qtdEixos ?? null},
      ${input.qtdRodas ?? null}, ${input.taraKg ?? null}, ${input.pbtKg ?? null},
      ${input.cmtKg ?? null}, ${input.ambienteTemperatura ?? null}, ${input.ambienteUmidade ?? null},
      ${horarios}::jsonb, ${input.resultado ?? null}, ${input.numeroCertificado ?? null},
      ${input.dataEmissao ?? null}, ${input.dataValidade ?? null}, ${input.responsavelTecnicoId ?? null}
    )
    on conflict (ordem_servico_id) do update set
      proprietario_nome = excluded.proprietario_nome,
      proprietario_documento = excluded.proprietario_documento,
      chassi = excluded.chassi,
      renavam = excluded.renavam,
      marca_modelo = excluded.marca_modelo,
      ano_fabricacao = excluded.ano_fabricacao,
      ano_modelo = excluded.ano_modelo,
      cor = excluded.cor,
      especie_tipo = excluded.especie_tipo,
      combustivel = excluded.combustivel,
      potencia_cilindrada = excluded.potencia_cilindrada,
      num_lugares = excluded.num_lugares,
      carroceria = excluded.carroceria,
      qtd_eixos = excluded.qtd_eixos,
      qtd_rodas = excluded.qtd_rodas,
      tara_kg = excluded.tara_kg,
      pbt_kg = excluded.pbt_kg,
      cmt_kg = excluded.cmt_kg,
      ambiente_temperatura = excluded.ambiente_temperatura,
      ambiente_umidade = excluded.ambiente_umidade,
      horarios = excluded.horarios,
      resultado = excluded.resultado,
      numero_certificado = excluded.numero_certificado,
      data_emissao = excluded.data_emissao,
      data_validade = excluded.data_validade,
      responsavel_tecnico_id = excluded.responsavel_tecnico_id
    returning ${sql.unsafe(LAUDO_COLUMNS)}`;
  return row;
}

/** The most recent inspection response linked to an OS, or null if none is linked. */
export async function findResponseIdForOs(osId: string): Promise<string | null> {
  const sql = db();
  const [row] = await sql`
    select id from checklist_responses
    where ordem_servico_id = ${osId}
    order by created_at desc
    limit 1`;
  return row?.id ?? null;
}

/** Attach a response to an OS (sets the laudo's inspection source). */
export async function linkResponseToOs(responseId: string, osId: string): Promise<boolean> {
  const sql = db();
  const rows = await sql`
    update checklist_responses set ordem_servico_id = ${osId}
    where id = ${responseId}
    returning id`;
  return rows.length > 0;
}

/** questionId → code for a template's mapped numeric questions. */
export async function findQuestionCodes(
  templateId: string,
): Promise<{ id: string; code: string }[]> {
  const sql = db();
  return await sql`
    select id, code from questions
    where template_id = ${templateId} and kind = 'numerico' and code is not null`;
}

export function osExists(id: string): Promise<boolean> {
  return db()`select 1 from ordens_servico where id = ${id} limit 1`.then(
    (rows: unknown[]) => rows.length > 0,
  );
}
