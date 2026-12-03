import { db } from "../../platform/db";
import { parseJsonColumn, parseJsonColumnDeep } from "../../platform/json-column";
import type {
  OrdemServicoLaudo,
  UpsertOrdemServicoLaudo,
  LaudoMeasurement,
  LaudoHorarios,
  ChecklistTemplate,
  Signature,
} from "@inspev/schema";

/** `horarios` is jsonb — Bun's SQL client hands it back as raw text. */
function parseLaudoRow(row: OrdemServicoLaudo): OrdemServicoLaudo {
  return { ...row, horarios: parseJsonColumn<LaudoHorarios>(row.horarios, {}) };
}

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
  created_at             as "createdAt",
  updated_at             as "updatedAt"`;

export async function findLaudoByOs(osId: string): Promise<OrdemServicoLaudo | null> {
  const sql = db();
  const [row] = await sql`
    select ${sql.unsafe(LAUDO_COLUMNS)} from ordem_servico_laudo where ordem_servico_id = ${osId}`;
  return row ? parseLaudoRow(row) : null;
}

/**
 * Insert or update the laudo row for an OS (1:1 via the unique ordem_servico_id).
 * All bloco A/C fields are optional and overwritten, so the web can save the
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
      tara_kg, pbt_kg, cmt_kg, ambiente_temperatura, ambiente_umidade, horarios
    ) values (
      ${osId}, ${input.proprietarioNome ?? null}, ${input.proprietarioDocumento ?? null},
      ${input.chassi ?? null}, ${input.renavam ?? null}, ${input.marcaModelo ?? null},
      ${input.anoFabricacao ?? null}, ${input.anoModelo ?? null}, ${input.cor ?? null},
      ${input.especieTipo ?? null}, ${input.combustivel ?? null}, ${input.potenciaCilindrada ?? null},
      ${input.numLugares ?? null}, ${input.carroceria ?? null}, ${input.qtdEixos ?? null},
      ${input.qtdRodas ?? null}, ${input.taraKg ?? null}, ${input.pbtKg ?? null},
      ${input.cmtKg ?? null}, ${input.ambienteTemperatura ?? null}, ${input.ambienteUmidade ?? null},
      ${horarios}::jsonb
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
      updated_at = now()
    returning ${sql.unsafe(LAUDO_COLUMNS)}`;
  return parseLaudoRow(row);
}

/**
 * Merges a partial update into the OS's laudo row (creating it if missing):
 * only keys present in `patch` change, so reception's CRLV data and the
 * inspector's ambient readings never clobber each other. `onlyEmpty` fills
 * just the fields that are still null (horários: just the missing keys) —
 * used for values arriving from the field, which must not overwrite an edit
 * already made in the office.
 */
export async function patchLaudoByOs(
  osId: string,
  patch: UpsertOrdemServicoLaudo,
  opts: { onlyEmpty?: boolean } = {},
): Promise<OrdemServicoLaudo> {
  const current = await findLaudoByOs(osId);
  const merged: Record<string, unknown> = current ? { ...current } : {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || key === "horarios") continue;
    if (opts.onlyEmpty && merged[key] != null) continue;
    merged[key] = value;
  }
  if (patch.horarios) {
    const existing = (current?.horarios ?? {}) as Record<string, string>;
    merged.horarios = opts.onlyEmpty ? { ...patch.horarios, ...existing } : { ...existing, ...patch.horarios };
  }
  return upsertLaudoByOs(osId, merged as UpsertOrdemServicoLaudo);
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

/**
 * Every numeric question of a template, for recovering a response's measured
 * values directly off the question's own unit/decimals/min/max — there's no
 * separate hardcoded measurement catalog to maintain per form.
 *
 * Fallback only: reads the *live* `questions` table by template id. A laudo
 * should prefer `numericQuestionSpecsFromTemplate` against the response's own
 * `template_snapshot` instead — the live template may have been edited since
 * the response was submitted (editing replaces the whole question set with
 * new ids), which would silently mismatch or drop answers here. This stays
 * only for responses inserted before snapshotting existed (null snapshot).
 */
export async function findNumericQuestionsLive(
  templateId: string,
): Promise<Omit<LaudoMeasurement, "value" | "verdict" | "note">[]> {
  const sql = db();
  return await sql`
    select
      id as "questionId", code, text as label, unit, decimals, min, max,
      instrument_code as "instrumentCode", group_key as "groupKey",
      row_label as "rowLabel", column_label as "columnLabel", group_layout as "groupLayout"
    from questions
    where template_id = ${templateId} and kind = 'numerico'
    order by position asc`;
}

/** Same shape as `findNumericQuestionsLive`, computed from an already-loaded
 * (and ideally snapshotted) template instead of a fresh query. */
export function numericQuestionSpecsFromTemplate(
  template: ChecklistTemplate,
): Omit<LaudoMeasurement, "value" | "verdict" | "note">[] {
  return template.questions
    .filter((q) => q.kind === "numerico")
    .map((q) => ({
      questionId: q.id,
      code: q.code,
      label: q.text,
      unit: q.unit,
      decimals: q.decimals,
      min: q.min,
      max: q.max,
      instrumentCode: q.instrumentCode,
      groupKey: q.groupKey,
      rowLabel: q.rowLabel,
      columnLabel: q.columnLabel,
      groupLayout: q.groupLayout ?? null,
    }));
}

export function osExists(id: string): Promise<boolean> {
  return db()`select 1 from ordens_servico where id = ${id} limit 1`.then(
    (rows: unknown[]) => rows.length > 0,
  );
}

/** The technical lead's signature on this OS's laudo, if signed. */
export async function findRtSignature(osId: string): Promise<Signature | null> {
  const [row] = await db()`select rt_signature as "sig" from ordem_servico_laudo where ordem_servico_id = ${osId}`;
  const sig = parseJsonColumnDeep<Signature | null>(row?.sig, null);
  return sig ? { ...sig, signedAt: new Date(sig.signedAt) } : null;
}

/** Sets (or clears, with null) the RT signature; the laudo row must exist. */
export async function setRtSignature(osId: string, sig: Signature | null): Promise<void> {
  await db()`
    update ordem_servico_laudo
    set rt_signature = ${sig ? JSON.stringify(sig) : null}::jsonb, updated_at = now()
    where ordem_servico_id = ${osId}`;
}
