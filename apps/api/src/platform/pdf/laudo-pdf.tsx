import React from "react";
import { Document, Page, Text, View, StyleSheet, Image, renderToBuffer } from "@react-pdf/renderer";
import {
  ANSWER_LABELS,
  SERVICE_TYPE_LABELS,
  OS_STATUS_LABELS,
  formatLimitRange,
  type LaudoView,
  type ChecklistTemplate,
  type Question,
} from "@inspev/schema";
import { config } from "../config";
import { readPhoto } from "../storage";

/**
 * Renders a laudo to PDF with `@react-pdf/renderer` (pure JS, no headless
 * browser to manage — keeps the API a single Bun process). The layout
 * reproduces the real forms' shape (header, bloco A/C, the A/R/NA grid with
 * `groupKey` questions pivoted into real tables, measurements, signatures)
 * rather than a generic dump of the data — see plan's "PDF generation".
 */

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 9, fontFamily: "Helvetica", color: "#1a1a1a" },
  titleBlock: { marginBottom: 12, borderBottom: "2pt solid #1a1a1a", paddingBottom: 8 },
  title: { fontSize: 16, fontFamily: "Helvetica-Bold" },
  subtitle: { fontSize: 10, color: "#555", marginTop: 2 },
  sectionTitle: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    marginTop: 14,
    marginBottom: 6,
    backgroundColor: "#f0f0f0",
    padding: 4,
  },
  row: { flexDirection: "row", marginBottom: 2 },
  fieldLabel: { width: "32%", color: "#555" },
  fieldValue: { width: "68%", fontFamily: "Helvetica-Bold" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  gridCell: { width: "33%", marginBottom: 4, paddingRight: 6 },
  table: { display: "flex", width: "100%", marginTop: 4 },
  tr: { flexDirection: "row", borderBottom: "0.5pt solid #ccc" },
  th: { fontFamily: "Helvetica-Bold", backgroundColor: "#1a1a1a", color: "#fff", padding: 4 },
  td: { padding: 4 },
  stageHeading: { fontSize: 10, fontFamily: "Helvetica-Bold", marginTop: 8, marginBottom: 3, color: "#333" },
  verdictBadge: { fontFamily: "Helvetica-Bold" },
  signatureRow: { flexDirection: "row", marginTop: 30, justifyContent: "space-between" },
  signatureBox: { width: "45%", borderTop: "1pt solid #1a1a1a", paddingTop: 4, textAlign: "center", fontSize: 8 },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 4, gap: 6 },
  photo: { width: 110, height: 80, objectFit: "cover", marginBottom: 4 },
  footer: { position: "absolute", bottom: 20, left: 32, right: 32, fontSize: 7, color: "#888", textAlign: "center" },
});

function Field({ label, value }: { label: string; value: string | number | null | undefined }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <View style={styles.row}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text style={styles.fieldValue}>{String(value)}</Text>
    </View>
  );
}

function verdictColor(verdict: string | null): string {
  switch (verdict) {
    case "conforme":
      return "#1a7a3c";
    case "atencao":
      return "#b8860b";
    case "nao_conforme":
      return "#b00020";
    default:
      return "#777";
  }
}

/**
 * Pivot questions sharing a groupKey into row×column cells for a real table.
 *
 * A template snapshot can hold more than one question for the same (row, col)
 * — an edited checklist keeps old, already-answered questions around instead
 * of deleting them (see `checklist.repo.updateTemplate`), and if an edit kept
 * the same row/column labels, both the retired and the current question land
 * on the same cell. `cells` holds every candidate per cell, not just one, so
 * the caller can pick whichever one this *specific* response actually
 * answered — picking blindly (e.g. "last in the array") can land on a
 * question this response never touched and wrongly render an empty cell.
 */
function groupByKey(questions: Question[]): { key: string; rows: string[]; cols: string[]; cells: Map<string, Question[]> }[] {
  const groups = new Map<string, Question[]>();
  for (const q of questions) {
    if (!q.groupKey) continue;
    const list = groups.get(q.groupKey) ?? [];
    list.push(q);
    groups.set(q.groupKey, list);
  }
  return [...groups.entries()].map(([key, qs]) => {
    const rows = [...new Set(qs.map((q) => q.rowLabel ?? ""))];
    const cols = [...new Set(qs.map((q) => q.columnLabel ?? ""))];
    const cells = new Map<string, Question[]>();
    for (const q of qs) {
      const cellKey = `${q.rowLabel ?? ""}|${q.columnLabel ?? ""}`;
      const list = cells.get(cellKey) ?? [];
      list.push(q);
      cells.set(cellKey, list);
    }
    return { key, rows, cols, cells };
  });
}

/** Picks the candidate question this response actually answered, falling
 * back to the last candidate (for an unanswered cell's label/unit metadata). */
function resolveCell(
  candidates: Question[] | undefined,
  answerByQuestion: Map<string, { questionId: string }>,
): Question | undefined {
  if (!candidates || candidates.length === 0) return undefined;
  return candidates.find((q) => answerByQuestion.has(q.id)) ?? candidates[candidates.length - 1];
}

async function photoDataUri(photoPath: string): Promise<string | null> {
  try {
    const file = readPhoto(photoPath);
    if (!(await file.exists())) return null;
    const buf = await file.arrayBuffer();
    const b64 = Buffer.from(buf).toString("base64");
    const mime = file.type || "image/jpeg";
    return `data:${mime};base64,${b64}`;
  } catch {
    return null;
  }
}

export async function renderLaudoPdf(view: LaudoView, template: ChecklistTemplate): Promise<Buffer> {
  const { ordemServico, laudo, response, measurements } = view;
  const answerByQuestion = new Map((response?.answers ?? []).map((a) => [a.questionId, a]));
  const flatQuestions = template.questions.filter((q) => !q.groupKey);
  const groups = groupByKey(template.questions);
  const measurementByQuestion = new Map(measurements.map((m) => [m.questionId, m]));

  // Pre-fetch any answer photos as data URIs (small MVP photo sets; fine inline).
  const photoUris = new Map<string, string>();
  for (const a of response?.answers ?? []) {
    for (const p of a.photos) {
      const uri = await photoDataUri(p.photoPath);
      if (uri) photoUris.set(`${a.questionId}:${p.slot}`, uri);
    }
  }

  const doc = (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.titleBlock}>
          <Text style={styles.title}>
            Laudo de Inspeção — {template.sourceForm ?? template.name}
          </Text>
          <Text style={styles.subtitle}>
            OS nº {ordemServico.numero} · {SERVICE_TYPE_LABELS[ordemServico.tipoServico]} ·{" "}
            {OS_STATUS_LABELS[ordemServico.status]}
          </Text>
          <Text style={styles.subtitle}>
            Veículo: {ordemServico.veiculoPlaca ?? ordemServico.veiculoChassi ?? "—"} · Cliente:{" "}
            {ordemServico.clienteNome}
          </Text>
        </View>

        <Text style={styles.sectionTitle}>Bloco A — Identificação do Veículo</Text>
        <View style={styles.grid}>
          <View style={styles.gridCell}><Field label="Proprietário" value={laudo.proprietarioNome} /></View>
          <View style={styles.gridCell}><Field label="CPF/CNPJ" value={laudo.proprietarioDocumento} /></View>
          <View style={styles.gridCell}><Field label="Chassi" value={laudo.chassi} /></View>
          <View style={styles.gridCell}><Field label="Renavam" value={laudo.renavam} /></View>
          <View style={styles.gridCell}><Field label="Marca/Modelo" value={laudo.marcaModelo} /></View>
          <View style={styles.gridCell}><Field label="Ano Fab./Modelo" value={laudo.anoFabricacao ? `${laudo.anoFabricacao}/${laudo.anoModelo ?? ""}` : null} /></View>
          <View style={styles.gridCell}><Field label="Cor" value={laudo.cor} /></View>
          <View style={styles.gridCell}><Field label="Espécie/Tipo" value={laudo.especieTipo} /></View>
          <View style={styles.gridCell}><Field label="Combustível" value={laudo.combustivel} /></View>
          <View style={styles.gridCell}><Field label="Potência/Cilindrada" value={laudo.potenciaCilindrada} /></View>
          <View style={styles.gridCell}><Field label="Nº Lugares" value={laudo.numLugares} /></View>
          <View style={styles.gridCell}><Field label="Carroceria" value={laudo.carroceria} /></View>
          <View style={styles.gridCell}><Field label="Eixos/Rodas" value={laudo.qtdEixos ? `${laudo.qtdEixos} / ${laudo.qtdRodas ?? ""}` : null} /></View>
          <View style={styles.gridCell}><Field label="Tara (kg)" value={laudo.taraKg} /></View>
          <View style={styles.gridCell}><Field label="PBT (kg)" value={laudo.pbtKg} /></View>
          <View style={styles.gridCell}><Field label="CMT (kg)" value={laudo.cmtKg} /></View>
        </View>

        <Text style={styles.sectionTitle}>Bloco C — Ambiente e Horários</Text>
        <View style={styles.grid}>
          <View style={styles.gridCell}><Field label="Temperatura (°C)" value={laudo.ambienteTemperatura} /></View>
          <View style={styles.gridCell}><Field label="Umidade (%)" value={laudo.ambienteUmidade} /></View>
          {Object.entries(laudo.horarios).map(([etapa, hora]) => (
            <View style={styles.gridCell} key={etapa}><Field label={etapa} value={hora} /></View>
          ))}
        </View>

        {template.stages.map((stage) => {
          const stageQuestions = flatQuestions.filter((q) => q.stageId === stage.id);
          if (stageQuestions.length === 0) return null;
          return (
            <View key={stage.id}>
              <Text style={styles.stageHeading}>{stage.name}</Text>
              <View style={styles.table}>
                <View style={[styles.tr]}>
                  <Text style={[styles.th, { width: "55%" }]}>Item</Text>
                  <Text style={[styles.th, { width: "20%" }]}>Resultado</Text>
                  <Text style={[styles.th, { width: "25%" }]}>Observação</Text>
                </View>
                {stageQuestions.map((q) => {
                  const answer = answerByQuestion.get(q.id);
                  const m = measurementByQuestion.get(q.id);
                  const resultText =
                    q.kind === "texto_livre"
                      ? answer?.textValue ?? "—"
                      : q.kind === "numerico" && answer?.numberValue != null
                        ? `${answer.numberValue}${q.unit ? ` ${q.unit}` : ""}`
                        : answer
                          ? ANSWER_LABELS[answer.value ?? "nao_se_aplica"]
                          : "—";
                  return (
                    <View style={styles.tr} key={q.id}>
                      <Text style={[styles.td, { width: "55%" }]}>
                        {q.text}
                        {m && formatLimitRange(m.min, m.max, m.unit) ? ` (${formatLimitRange(m.min, m.max, m.unit)})` : ""}
                        {m?.instrumentCode ? ` · Instr. ${m.instrumentCode}` : ""}
                      </Text>
                      <Text style={[styles.td, styles.verdictBadge, { width: "20%", color: verdictColor(answer?.value ?? null) }]}>
                        {resultText}
                      </Text>
                      <Text style={[styles.td, { width: "25%" }]}>{answer?.note ?? ""}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}

        {groups.map((g) => (
          <View key={g.key}>
            <Text style={styles.stageHeading}>{g.key}</Text>
            <View style={styles.table}>
              <View style={styles.tr}>
                <Text style={[styles.th, { width: `${100 / (g.cols.length + 1)}%` }]}> </Text>
                {g.cols.map((col) => (
                  <Text key={col} style={[styles.th, { width: `${100 / (g.cols.length + 1)}%` }]}>{col}</Text>
                ))}
              </View>
              {g.rows.map((row) => (
                <View style={styles.tr} key={row}>
                  <Text style={[styles.td, { width: `${100 / (g.cols.length + 1)}%`, fontFamily: "Helvetica-Bold" }]}>{row}</Text>
                  {g.cols.map((col) => {
                    const q = resolveCell(g.cells.get(`${row}|${col}`), answerByQuestion);
                    const answer = q ? answerByQuestion.get(q.id) : undefined;
                    const text =
                      q?.kind === "numerico"
                        ? answer?.numberValue != null ? `${answer.numberValue}${q.unit ? ` ${q.unit}` : ""}` : "—"
                        : answer
                          ? ANSWER_LABELS[answer.value ?? "nao_se_aplica"]
                          : "—";
                    return (
                      <Text
                        key={col}
                        style={[styles.td, { width: `${100 / (g.cols.length + 1)}%`, color: verdictColor(answer?.value ?? null) }]}
                      >
                        {text}
                      </Text>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        ))}

        {photoUris.size > 0 && (
          <View>
            <Text style={styles.sectionTitle}>Evidências Fotográficas</Text>
            <View style={styles.photoGrid}>
              {[...photoUris.entries()].map(([key, uri]) => (
                // eslint-disable-next-line react/jsx-key
                <Image key={key} src={uri} style={styles.photo} />
              ))}
            </View>
          </View>
        )}

        <View style={styles.signatureRow}>
          <Text style={styles.signatureBox}>Inspetor</Text>
          <Text style={styles.signatureBox}>Responsável Técnico</Text>
        </View>

        <Text style={styles.footer}>
          Gerado por INSPEV em {new Date().toLocaleString("pt-BR")} · {config.publicApiUrl || "inspev"}
        </Text>
      </Page>
    </Document>
  );

  return renderToBuffer(doc);
}
