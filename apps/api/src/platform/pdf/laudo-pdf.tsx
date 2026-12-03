import React from "react";
import path from "node:path";
import { Document, Page, Text, View, StyleSheet, Image, Svg, Path, Circle, Line, renderToBuffer } from "@react-pdf/renderer";
import {
  INSPECTION_KIND_LABELS,
  SERVICE_TYPE_LABELS,
  formatLimitRange,
  groupLayoutOf,
  minReading,
  type Answer,
  type GroupLayout,
  type AnswerValue,
  type ChecklistTemplate,
  type LaudoView,
  type Question,
  type Signature,
} from "@inspev/schema";
import { readPhotoBytes } from "../storage";

/**
 * Renders a laudo as the INSPEV paper form it digitizes (FORM-TEC-002.1 and
 * siblings in `inspection-regulation-brazil/`): logo + form-code header, the
 * DATA/PLACA/OS strip, every numbered section as a two-column item grid with
 * A / R / NA tick columns, axle/compartment tables, ambient requirements,
 * "dados atuais do veículo", observations, signatures, legend and an
 * "NN/TT FORM NAME" footer. Pure JS via `@react-pdf/renderer`, so the API stays
 * a single Bun process. One layout serves every form — each template's stages
 * and printed item numbers (`itemCode`) supply the per-form content.
 */

const INK = "#111111";
const GRID = "#444444";
const SHADE = "#d9d9d9";
const LIGHT = "#f2f2f2";
const RED = "#b00020";

const LOGO_PATH = path.join(import.meta.dir, "../../../assets/logo.jpg");

const s = StyleSheet.create({
  page: { paddingTop: 22, paddingBottom: 40, paddingHorizontal: 22, fontSize: 7.5, fontFamily: "Helvetica", color: INK },
  box: { borderWidth: 0.8, borderColor: GRID },
  row: { flexDirection: "row" },
  cell: { borderRightWidth: 0.5, borderColor: GRID, paddingHorizontal: 3, paddingVertical: 1.6, justifyContent: "center" },
  bold: { fontFamily: "Helvetica-Bold" },
  // Header
  logoRow: { alignItems: "center", paddingVertical: 4, borderBottomWidth: 0.5, borderColor: GRID },
  logo: { height: 34, objectFit: "contain" },
  formCode: { width: 74, fontFamily: "Helvetica-Bold", fontSize: 7.5, textAlign: "center" },
  titleCell: { flex: 1, alignItems: "center", paddingVertical: 4 },
  titleKicker: { fontSize: 7, fontFamily: "Helvetica-Bold", textAlign: "center" },
  title: { fontSize: 12, fontFamily: "Helvetica-Bold", textAlign: "center", marginTop: 1 },
  titleSub: { fontSize: 6.5, textAlign: "center", marginTop: 1, color: "#333" },
  metaCell: { width: 92, alignItems: "center" },
  metaLabel: { fontSize: 6, fontFamily: "Helvetica-Bold", color: "#333" },
  metaValue: { fontSize: 8, textAlign: "center", marginTop: 1 },
  strip: { flexDirection: "row", borderTopWidth: 0, minHeight: 20 },
  stripLabel: { fontSize: 6, fontFamily: "Helvetica-Bold", color: "#333" },
  stripValue: { fontSize: 9, fontFamily: "Helvetica-Bold", marginTop: 1 },
  // Sections
  sectionGap: { height: 4 },
  sectionHead: { flexDirection: "row", backgroundColor: SHADE, borderBottomWidth: 0.5, borderColor: GRID },
  half: { width: "50%", flexDirection: "row" },
  halfDivider: { borderRightWidth: 0.8, borderColor: GRID },
  codeCol: { width: 47, fontSize: 7 },
  textCol: { flex: 1 },
  markCol: { width: 15, alignItems: "center", paddingHorizontal: 0 },
  itemRow: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: GRID, minHeight: 11 },
  mark: { fontSize: 8, fontFamily: "Helvetica-Bold", textAlign: "center" },
  detail: { fontSize: 6.5, color: "#333", marginTop: 1 },
  // Tables
  tableHead: { backgroundColor: LIGHT, fontFamily: "Helvetica-Bold", fontSize: 6.8, textAlign: "center" },
  tableCell: { flex: 1, textAlign: "center" },
  // Result / blocks
  blockHead: { flexDirection: "row", backgroundColor: SHADE, borderBottomWidth: 0.5, borderColor: GRID, paddingVertical: 2 },
  fieldLabel: { fontSize: 5.8, fontFamily: "Helvetica-Bold", color: "#333" },
  fieldValue: { fontSize: 8, marginTop: 1, minHeight: 9 },
  verdictBig: { fontSize: 14, fontFamily: "Helvetica-Bold", textAlign: "center" },
  obsLine: { borderBottomWidth: 0.5, borderColor: "#999", paddingVertical: 2.5, fontSize: 7.5 },
  signatures: { flexDirection: "row", justifyContent: "space-around", alignItems: "flex-end", marginTop: 14 },
  signatureInk: { height: 46, width: "100%", alignItems: "center", justifyContent: "flex-end" },
  signatureStamp: { fontSize: 5.8, color: "#444", marginTop: 1 },
  signature: { width: "38%", borderTopWidth: 0.8, borderColor: INK, paddingTop: 3, alignItems: "center" },
  legend: { marginTop: 8, fontSize: 7 },
  footer: { position: "absolute", bottom: 16, left: 22, right: 22, flexDirection: "row", justifyContent: "space-between", fontSize: 6.5, color: "#444" },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  photoCard: { width: "31.5%", borderWidth: 0.5, borderColor: GRID, padding: 3 },
  photo: { width: "100%", height: 110, objectFit: "cover" },
  photoCaption: { fontSize: 6.5, marginTop: 2 },
});

// ---- text helpers ----

/** The standard PDF fonts are WinAnsi-only; map the few symbols the forms use that it lacks. */
function t(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replaceAll("≤", "<=")
    .replaceAll("≥", ">=")
    .replaceAll("⁻¹", "-1")
    .replaceAll("⁻", "-")
    .replaceAll("¹", "1")
    .replaceAll("✓", "X")
    .replace(/[^\u0000-ÿ–—‘’“”•…€]/g, "");
}

const pad2 = (n: number) => String(n).padStart(2, "0");

function fmtNumber(n: number, decimals: number): string {
  return n.toFixed(decimals).replace(".", ",");
}

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
}

/** "05. Sistema de freios" → { num: "05", title: "SISTEMA DE FREIOS" }; unnumbered stages number by position. */
function splitStageName(name: string, index: number): { num: string; title: string } {
  const m = /^(\d{1,2})\.?\s+(.+)$/.exec(name.trim());
  return m ? { num: pad2(Number(m[1])), title: m[2]!.toUpperCase() } : { num: pad2(index + 1), title: name.toUpperCase() };
}

// ---- model ----

type Mark = "A" | "R" | "NA" | null;

function markFor(value: AnswerValue | null | undefined): Mark {
  switch (value) {
    case "conforme":
    case "atencao":
      return "A";
    case "nao_conforme":
      return "R";
    case "nao_se_aplica":
      return "NA";
    default:
      return null;
  }
}

type PrintedItem = { code: string; question: Question; answer: Answer | undefined };
type PrintedTable = { title: string; rows: string[]; cols: string[]; cells: Map<string, Question[]>; layout: GroupLayout };
type PrintedSection = { num: string; title: string; items: PrintedItem[]; tables: PrintedTable[] };

/**
 * Picks, among the questions sharing a table cell, the one this response
 * answered. An edited template keeps already-answered questions around, so a
 * snapshot can hold several candidates for the same (row, col).
 */
function resolveCell(candidates: Question[] | undefined, answers: Map<string, Answer>): Question | undefined {
  if (!candidates?.length) return undefined;
  return candidates.find((q) => answers.has(q.id)) ?? candidates[candidates.length - 1];
}

function buildSections(template: ChecklistTemplate, answers: Map<string, Answer>): PrintedSection[] {
  const stages = [...template.stages].sort((a, b) => a.position - b.position);
  const buckets: { name: string; questions: Question[] }[] = stages.map((st) => ({
    name: st.name,
    questions: template.questions.filter((q) => q.stageId === st.id),
  }));
  const orphans = template.questions.filter((q) => !stages.some((st) => st.id === q.stageId));
  // Detached (retired) questions only matter if this response actually answered them.
  const answeredOrphans = orphans.filter((q) => answers.has(q.id));
  if (stages.length === 0) buckets.push({ name: template.name, questions: template.questions });
  else if (answeredOrphans.length) buckets.push({ name: "Outros itens", questions: answeredOrphans });

  return buckets
    .map((b, i) => {
      const { num, title } = splitStageName(b.name, i);
      const flat = b.questions.filter((q) => !q.groupKey).sort((x, y) => x.position - y.position);
      const items = flat.map((q, qi) => ({
        code: q.itemCode ?? `${num}.${pad2(qi + 1)}`,
        question: q,
        answer: answers.get(q.id),
      }));
      const groups = new Map<string, Question[]>();
      for (const q of b.questions) {
        if (!q.groupKey) continue;
        groups.set(q.groupKey, [...(groups.get(q.groupKey) ?? []), q]);
      }
      const tables = [...groups.entries()].map(([title, qs]) => {
        const cells = new Map<string, Question[]>();
        for (const q of qs) {
          const k = `${q.rowLabel ?? ""}|${q.columnLabel ?? ""}`;
          cells.set(k, [...(cells.get(k) ?? []), q]);
        }
        return {
          title,
          rows: [...new Set(qs.map((q) => q.rowLabel ?? ""))],
          cols: [...new Set(qs.map((q) => q.columnLabel ?? ""))],
          cells,
          layout: groupLayoutOf(qs),
        };
      });
      return { num, title, items, tables };
    })
    .filter((sec) => sec.items.length > 0 || sec.tables.length > 0);
}

// ---- components ----

function MarkCells({ mark }: { mark: Mark }) {
  return (
    <>
      {(["A", "R", "NA"] as const).map((col, i) => (
        <View key={col} style={[s.cell, s.markCol, i === 2 ? { borderRightWidth: 0 } : {}]}>
          <Text style={[s.mark, mark === "R" && col === "R" ? { color: RED } : {}]}>{mark === col ? "X" : ""}</Text>
        </View>
      ))}
    </>
  );
}

function ItemDetail({ item }: { item: PrintedItem }) {
  const { question: q, answer: a } = item;
  const parts: string[] = [];
  if (q.kind === "numerico") {
    if (a?.numberValue != null) parts.push(`Medido: ${fmtNumber(a.numberValue, q.decimals)} ${q.unit}`);
    else if (a?.value !== "nao_se_aplica") parts.push(`Medido: ______ ${q.unit}`);
    const range = formatLimitRange(q.min, q.max, q.unit);
    if (range) parts.push(`Limite: ${range}`);
    if (q.instrumentCode) parts.push(`EIME: ${q.instrumentCode}`);
  }
  if (q.kind === "texto_livre" && a?.textValue) parts.push(a.textValue);
  if (a?.value === "atencao") parts.push("Aprovado com atenção (*)");
  if (parts.length === 0) return null;
  return <Text style={s.detail}>{t(parts.join("  ·  "))}</Text>;
}

function ItemHalf({ item, divider }: { item: PrintedItem | undefined; divider: boolean }) {
  return (
    <View style={[s.half, divider ? s.halfDivider : {}]}>
      <View style={[s.cell, s.codeCol]}>
        <Text>{item ? item.code : ""}</Text>
      </View>
      <View style={[s.cell, s.textCol]}>
        {item && (
          <>
            <Text>{t(item.question.text)}</Text>
            <ItemDetail item={item} />
          </>
        )}
      </View>
      {item && item.question.kind === "texto_livre" ? (
        <View style={[s.cell, { width: 45, borderRightWidth: 0 }]} />
      ) : (
        <MarkCells mark={item ? markFor(item.answer?.value) : null} />
      )}
    </View>
  );
}

function SectionHeader({ num, title }: { num: string; title: string }) {
  const marks = (
    <>
      {["A", "R", "NA"].map((m, i) => (
        <View key={m} style={[s.cell, s.markCol, i === 2 ? { borderRightWidth: 0 } : {}]}>
          <Text style={s.bold}>{m}</Text>
        </View>
      ))}
    </>
  );
  return (
    <View style={s.sectionHead} wrap={false}>
      <View style={[s.half, s.halfDivider]}>
        <View style={[s.cell, s.codeCol]}>
          <Text style={s.bold}>{num}.</Text>
        </View>
        <View style={[s.cell, s.textCol]}>
          <Text style={s.bold}>{t(title)}</Text>
        </View>
        {marks}
      </View>
      <View style={s.half}>
        <View style={[s.cell, s.textCol]} />
        {marks}
      </View>
    </View>
  );
}

/**
 * A `quadrantes` group as on the paper "Grade de inspeção": one circle per row
 * (tank head, cover…) with each quadrant's reading in place, and the minimum
 * found underneath.
 */
function QuadrantTable({ table, answers }: { table: PrintedTable; answers: Map<string, Answer> }) {
  const D = 118;
  // centre of each quadrant: top-left, top-right, bottom-left, bottom-right
  const at = [
    { top: D * 0.3 - 5, left: D * 0.05, width: D * 0.5 },
    { top: D * 0.3 - 5, left: D * 0.45, width: D * 0.5 },
    { top: D * 0.7 - 5, left: D * 0.05, width: D * 0.5 },
    { top: D * 0.7 - 5, left: D * 0.45, width: D * 0.5 },
  ];
  const cell = (row: string, col: string) => {
    const q = resolveCell(table.cells.get(`${row}|${col}`), answers);
    return q ? { q, a: answers.get(q.id) } : null;
  };
  const all = table.rows.flatMap((row) => table.cols.map((col) => cell(row, col)));
  const unit = all.find((c) => c?.q.kind === "numerico")?.q;
  const min = minReading(all.map((c) => c?.a?.numberValue));
  return (
    <View wrap={false} style={{ borderBottomWidth: 0.5, borderColor: GRID, paddingVertical: 6 }}>
      <Text style={[s.bold, { textAlign: "center", marginBottom: 4 }]}>
        {t(`${table.title.toUpperCase()}${unit?.kind === "numerico" ? ` (${unit.unit})` : ""}`)}
      </Text>
      <View style={{ flexDirection: "row", justifyContent: "center", flexWrap: "wrap" }}>
        {table.rows.map((row) => (
          <View key={row} style={{ alignItems: "center", marginHorizontal: 14 }}>
            <Text style={[s.bold, { marginBottom: 2 }]}>{t(row.toUpperCase())}</Text>
            <View style={{ width: D, height: D, position: "relative" }}>
              <Svg width={D} height={D} viewBox="0 0 100 100" style={{ position: "absolute", top: 0, left: 0 }}>
                <Circle cx="50" cy="50" r="48" stroke={GRID} strokeWidth={1.2} fill="none" />
                <Line x1="2" y1="50" x2="98" y2="50" stroke={GRID} strokeWidth={0.6} />
                <Line x1="50" y1="2" x2="50" y2="98" stroke={GRID} strokeWidth={0.6} />
              </Svg>
              {table.cols.slice(0, 4).map((col, i) => {
                const c = cell(row, col);
                const v = c?.q.kind === "numerico" && c.a?.numberValue != null ? fmtNumber(c.a.numberValue, c.q.decimals) : "";
                const red = markFor(c?.a?.value) === "R";
                return (
                  <Text
                    key={col}
                    style={[{ position: "absolute", textAlign: "center", fontSize: 9 }, at[i]!, red ? { color: RED, fontFamily: "Helvetica-Bold" } : { fontFamily: "Helvetica-Bold" }]}
                  >
                    {v}
                  </Text>
                );
              })}
            </View>
          </View>
        ))}
      </View>
      <Text style={{ textAlign: "center", marginTop: 4 }}>
        {t(`Espessura mínima encontrada: ${min == null ? "______" : fmtNumber(min, unit?.kind === "numerico" ? unit.decimals : 1)} ${unit?.kind === "numerico" ? unit.unit : ""}`)}
      </Text>
    </View>
  );
}

function SectionTable({ table, answers }: { table: PrintedTable; answers: Map<string, Answer> }) {
  if (table.layout === "quadrantes") return <QuadrantTable table={table} answers={answers} />;
  return (
    <View wrap={false} style={{ borderBottomWidth: 0.5, borderColor: GRID }}>
      <View style={[s.row, { borderBottomWidth: 0.5, borderColor: GRID }]}>
        <View style={[s.cell, { width: 110 }, s.tableHead]}>
          <Text>{t(table.title.toUpperCase())}</Text>
        </View>
        {table.cols.map((col, i) => (
          <View key={col} style={[s.cell, s.tableCell, s.tableHead, i === table.cols.length - 1 ? { borderRightWidth: 0 } : {}]}>
            <Text>{t(col.toUpperCase())}</Text>
          </View>
        ))}
      </View>
      {table.rows.map((row) => (
        <View key={row} style={[s.row, { borderBottomWidth: 0.5, borderColor: GRID }]}>
          <View style={[s.cell, { width: 110 }]}>
            <Text style={s.bold}>{t(row)}</Text>
          </View>
          {table.cols.map((col, i) => {
            const q = resolveCell(table.cells.get(`${row}|${col}`), answers);
            const a = q ? answers.get(q.id) : undefined;
            const mark = markFor(a?.value);
            let label = "";
            if (q?.kind === "numerico" && a?.numberValue != null) label = `${fmtNumber(a.numberValue, q.decimals)} ${q.unit}`;
            if (mark) label = label ? `${label}  (${mark})` : mark;
            return (
              <View key={col} style={[s.cell, s.tableCell, i === table.cols.length - 1 ? { borderRightWidth: 0 } : {}]}>
                <Text style={[{ textAlign: "center" }, mark === "R" ? { color: RED, fontFamily: "Helvetica-Bold" } : {}]}>
                  {t(label)}
                </Text>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Section({ section, answers }: { section: PrintedSection; answers: Map<string, Answer> }) {
  // Paper layout: lower numbers fill the left column, the rest the right one.
  const half = Math.ceil(section.items.length / 2);
  const left = section.items.slice(0, half);
  const right = section.items.slice(half);
  return (
    <View>
      <View style={s.sectionGap} />
      <View style={s.box}>
        <SectionHeader num={section.num} title={section.title} />
        {left.map((item, i) => (
          <View key={item.question.id} style={s.itemRow} wrap={false}>
            <ItemHalf item={item} divider />
            <ItemHalf item={right[i]} divider={false} />
          </View>
        ))}
        {section.tables.map((tb) => (
          <SectionTable key={tb.title} table={tb} answers={answers} />
        ))}
      </View>
    </View>
  );
}

function Field({ label, value, flex = 1, last = false }: { label: string; value: unknown; flex?: number; last?: boolean }) {
  const shown =
    value === null || value === undefined || value === ""
      ? ""
      : typeof value === "number"
        ? value.toLocaleString("pt-BR")
        : String(value);
  return (
    <View style={[s.cell, { flex }, last ? { borderRightWidth: 0 } : {}]}>
      <Text style={s.fieldLabel}>{t(label)}</Text>
      <Text style={s.fieldValue}>{t(shown)}</Text>
    </View>
  );
}

function BlockHead({ num, title, right }: { num: string; title: string; right?: string }) {
  return (
    <View style={s.blockHead}>
      <Text style={[s.bold, { width: 47, paddingLeft: 3 }]}>{num}</Text>
      <Text style={[s.bold, { flex: 1 }]}>{t(title)}</Text>
      {right && <Text style={[{ paddingRight: 4, fontSize: 6.5 }]}>{t(right)}</Text>}
    </View>
  );
}

/** Signature line with the drawn signature (vector) above it and an e-signature stamp below. */
function SignatureBlock({ role, sig, fallbackName }: { role: string; sig: Signature | null; fallbackName: string | null }) {
  return (
    <View style={{ width: "38%", alignItems: "center" }}>
      <View style={s.signatureInk}>
        {sig?.image ? (
          <Image src={sig.image} style={{ maxWidth: 170, maxHeight: 44, objectFit: "contain" }} />
        ) : sig?.path ? (
          <Svg viewBox={`0 0 ${sig.width} ${sig.height}`} style={{ width: 170, height: 44 }}>
            <Path d={sig.path} stroke="#0b2a6b" strokeWidth={Math.max(sig.width, sig.height) / 120} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        ) : null}
      </View>
      <View style={[s.signature, { width: "100%" }]}>
        <Text style={s.bold}>{role}</Text>
        <Text style={{ fontSize: 7, marginTop: 1 }}>{t(sig?.signerName || fallbackName || "")}</Text>
        {sig && (
          <Text style={s.signatureStamp}>Assinado eletronicamente em {fmtDateTime(sig.signedAt)}</Text>
        )}
      </View>
    </View>
  );
}

async function photoDataUri(photoPath: string): Promise<string | null> {
  try {
    const photo = await readPhotoBytes(photoPath);
    if (!photo) return null;
    return `data:${photo.contentType};base64,${Buffer.from(photo.bytes).toString("base64")}`;
  } catch {
    return null;
  }
}

async function logoDataUri(): Promise<string | null> {
  try {
    const file = Bun.file(LOGO_PATH);
    if (!(await file.exists())) return null;
    return `data:image/jpeg;base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
  } catch {
    return null;
  }
}

export async function renderLaudoPdf(
  view: LaudoView,
  template: ChecklistTemplate,
  opts: { preview?: boolean } = {},
): Promise<Buffer> {
  const { ordemServico: os, laudo, response } = view;
  const preview = opts.preview ?? false;
  const answers = new Map((response?.answers ?? []).map((a) => [a.questionId, a]));
  const sections = buildSections(template, answers);
  const allItems = sections.flatMap((sec) => sec.items);
  const codeByQuestion = new Map(allItems.map((it) => [it.question.id, it.code]));

  const judged = (response?.answers ?? []).filter((a) => a.value);
  const count = (v: AnswerValue) => judged.filter((a) => a.value === v).length;
  const reprovados = count("nao_conforme");
  const overall =
    os.status === "aprovada" || os.status === "reprovada"
      ? os.status === "aprovada"
      : reprovados === 0;

  const formCode = (template.sourceForm ?? "").replace(/\s*rev\.?\s*\S+$/i, "").trim() || "LAUDO";
  const revMatch = /rev\.?\s*(\S+)/i.exec(template.sourceForm ?? "");
  const footerName = t(template.name.toUpperCase());

  const notes = (response?.answers ?? [])
    .filter((a) => a.note?.trim())
    .map((a) => `${codeByQuestion.get(a.questionId) ?? "—"}  ${a.note!.trim()}`);
  const observations = [...(os.observacoes ? [os.observacoes] : []), ...notes];

  const photos: { uri: string; caption: string }[] = [];
  for (const a of response?.answers ?? []) {
    for (const p of a.photos) {
      const uri = await photoDataUri(p.photoPath);
      if (uri) photos.push({ uri, caption: `${codeByQuestion.get(a.questionId) ?? ""} · ${p.slot}` });
    }
  }
  const logo = await logoDataUri();
  const horarios = Object.entries(laudo.horarios ?? {});

  const doc = (
    <Document title={`${formCode} — OS ${os.numero}`} author="INSPEV" subject={template.name}>
      <Page size="A4" style={s.page}>
        {/* ---- Header (as printed on the form) ---- */}
        <View style={s.box}>
          {logo && (
            <View style={s.logoRow}>
              <Image src={logo} style={s.logo} />
            </View>
          )}
          <View style={s.row}>
            <View style={[s.cell, s.formCode]}>
              <Text>{t(formCode)}</Text>
            </View>
            <View style={[s.cell, s.titleCell]}>
              <Text style={s.titleKicker}>LISTA PARA INSPEÇÃO DE VEÍCULOS RODOVIÁRIOS</Text>
              <Text style={s.title}>{t(template.name.toUpperCase())}</Text>
              <Text style={s.titleSub}>{t(SERVICE_TYPE_LABELS[os.tipoServico])}</Text>
            </View>
            <View style={[s.cell, { width: 34, alignItems: "center" }]}>
              <Text style={s.metaLabel}>REV.</Text>
              <Text style={s.metaValue}>{t(revMatch?.[1] ?? "—")}</Text>
            </View>
            <View style={[s.cell, s.metaCell]}>
              <Text style={s.metaLabel}>INSPETOR</Text>
              <Text style={s.metaValue}>{t(os.inspetorNome ?? "—")}</Text>
            </View>
            <View style={[s.cell, s.metaCell, { borderRightWidth: 0 }]}>
              <Text style={s.metaLabel}>MODALIDADE</Text>
              <Text style={s.metaValue}>{t(os.modalidade ? INSPECTION_KIND_LABELS[os.modalidade] : "—")}</Text>
            </View>
          </View>
        </View>
        <View style={[s.box, s.strip, { borderTopWidth: 0 }]}>
          <View style={[s.cell, { flex: 1 }]}>
            <Text style={s.stripLabel}>DATA:</Text>
            <Text style={s.stripValue}>{preview ? "" : fmtDate(response?.completedAt ?? response?.startedAt ?? os.createdAt)}</Text>
          </View>
          <View style={[s.cell, { flex: 1.2 }]}>
            <Text style={s.stripLabel}>PLACA:</Text>
            <Text style={s.stripValue}>{preview ? "" : t(os.veiculoPlaca ?? "—")}</Text>
          </View>
          <View style={[s.cell, { flex: 1.6 }]}>
            <Text style={s.stripLabel}>CHASSI:</Text>
            <Text style={s.stripValue}>{preview ? "" : t(laudo.chassi ?? os.veiculoChassi ?? "—")}</Text>
          </View>
          <View style={[s.cell, { flex: 0.8, borderRightWidth: 0 }]}>
            <Text style={s.stripLabel}>OS:</Text>
            <Text style={s.stripValue}>{preview ? "" : String(os.numero).padStart(6, "0")}</Text>
          </View>
        </View>

        {/* ---- Numbered sections ---- */}
        {sections.map((sec) => (
          <Section key={`${sec.num}-${sec.title}`} section={sec} answers={answers} />
        ))}

        {/* ---- Requisitos ambientais ---- */}
        <View style={s.sectionGap} />
        <View style={s.box} wrap={false}>
          <BlockHead num="" title="REQUISITOS AMBIENTAIS E HORÁRIOS" right="EIME: PI072" />
          <View style={s.row}>
            <Field label="TEMPERATURA (ºC)" value={laudo.ambienteTemperatura} />
            <Field label="UMIDADE (%)" value={laudo.ambienteUmidade} />
            <Field label="INÍCIO DA INSPEÇÃO" value={fmtDateTime(response?.startedAt)} />
            <Field label="TÉRMINO DA INSPEÇÃO" value={fmtDateTime(response?.completedAt)} last />
          </View>
          {horarios.length > 0 && (
            <View style={[s.row, { borderTopWidth: 0.5, borderColor: GRID, flexWrap: "wrap" }]}>
              {horarios.map(([etapa, hora]) => (
                <View key={etapa} style={[s.cell, { width: "16.66%", borderBottomWidth: 0.5 }]}>
                  <Text style={s.fieldLabel}>{t(etapa.toUpperCase())}</Text>
                  <Text style={s.fieldValue}>{t(hora)}</Text>
                </View>
              ))}
            </View>
          )}
        </View>

        {/* ---- Dados atuais do veículo ---- */}
        <View style={s.sectionGap} />
        <View style={s.box} wrap={false}>
          <BlockHead num="" title="DADOS ATUAIS DO VEÍCULO" />
          <View style={s.row}>
            <Field label="PROPRIETÁRIO" value={laudo.proprietarioNome ?? os.clienteNome} flex={2} />
            <Field label="CPF/CNPJ" value={laudo.proprietarioDocumento ?? os.clienteDocumento} />
            <Field label="RENAVAM" value={laudo.renavam} last />
          </View>
          <View style={[s.row, { borderTopWidth: 0.5, borderColor: GRID }]}>
            <Field label="MARCA/MODELO" value={laudo.marcaModelo ?? os.veiculoDescricao} flex={2} />
            <Field label="ESPÉCIE/TIPO" value={laudo.especieTipo} />
            <Field
              label="ANO FAB./MOD."
              value={laudo.anoFabricacao ? `${laudo.anoFabricacao}/${laudo.anoModelo ?? ""}` : null}
              last
            />
          </View>
          <View style={[s.row, { borderTopWidth: 0.5, borderColor: GRID }]}>
            <Field label="POT./CIL." value={laudo.potenciaCilindrada} />
            <Field label="COMBUSTÍVEL" value={laudo.combustivel} />
            <Field label="Nº LUGARES" value={laudo.numLugares} />
            <Field label="CARROCERIA" value={laudo.carroceria} />
            <Field label="COR" value={laudo.cor} last />
          </View>
          <View style={[s.row, { borderTopWidth: 0.5, borderColor: GRID }]}>
            <Field label="EIXOS / RODAS" value={laudo.qtdEixos ? `${laudo.qtdEixos} / ${laudo.qtdRodas ?? ""}` : null} />
            <Field label="TARA (kg)" value={laudo.taraKg} />
            <Field label="PBT (kg)" value={laudo.pbtKg} />
            <Field label="CMT (kg)" value={laudo.cmtKg} last />
          </View>
        </View>

        {/* ---- Resultado ---- */}
        <View style={s.sectionGap} />
        <View style={[s.box, s.row]} wrap={false}>
          <View style={[s.cell, { flex: 1.3, paddingVertical: 6 }]}>
            <Text style={s.fieldLabel}>RESULTADO DA INSPEÇÃO</Text>
            {preview ? (
              <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", marginTop: 5 }}>(   ) APROVADO     (   ) REPROVADO</Text>
            ) : (
              <Text style={[s.verdictBig, { color: overall ? INK : RED, marginTop: 3 }]}>
                {overall ? "APROVADO" : "REPROVADO"}
              </Text>
            )}
          </View>
          <Field label="APROVADOS (A)" value={preview ? null : count("conforme") + count("atencao")} />
          <Field label="REPROVADOS (R)" value={preview ? null : reprovados} />
          <Field label="NÃO APLICÁVEIS (NA)" value={preview ? null : count("nao_se_aplica")} />
          <Field label="COM ATENÇÃO (*)" value={preview ? null : count("atencao")} last />
        </View>

        {/* ---- Observações ---- */}
        <View style={s.sectionGap} />
        <View wrap={false}>
          <View style={[s.box, s.blockHead, { width: 200 }]}>
            <Text style={[s.bold, { paddingLeft: 3 }]}>OBSERVAÇÕES:</Text>
          </View>
          {(observations.length ? observations : ["", "", ""]).map((line, i) => (
            <Text key={i} style={s.obsLine}>
              {t(line) || " "}
            </Text>
          ))}
        </View>

        {/* ---- Assinaturas + legenda ---- */}
        <View wrap={false}>
          <View style={s.signatures}>
            <SignatureBlock role="Inspetor" sig={view.signatures?.inspector ?? null} fallbackName={os.inspetorNome} />
            <SignatureBlock role="Responsável Técnico" sig={view.signatures?.rt ?? null} fallbackName={null} />
          </View>
          <Text style={s.legend}>
            <Text style={s.bold}>Legenda: </Text>
            A = Aprovado    R = Reprovado    NA = Não aplicável    (*) = Aprovado com atenção
          </Text>
        </View>

        {/* ---- Evidências fotográficas ---- */}
        {photos.length > 0 && (
          <View break>
            <View style={s.box}>
              <BlockHead num="" title="REGISTRO FOTOGRÁFICO" right={`${photos.length} foto(s)`} />
            </View>
            <View style={s.photoGrid}>
              {photos.map((p, i) => (
                <View key={i} style={s.photoCard} wrap={false}>
                  <Image src={p.uri} style={s.photo} />
                  <Text style={s.photoCaption}>{t(p.caption)}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={s.footer} fixed>
          <Text>
            {preview
              ? `${t(template.sourceForm ?? "")} · MODELO (PRÉ-VISUALIZAÇÃO) · v${template.version}`
              : `${t(template.sourceForm ?? "")} · OS ${String(os.numero).padStart(6, "0")} · Emitido em ${fmtDateTime(new Date())}`}
          </Text>
          <Text
            render={({ pageNumber, totalPages }) => `${pad2(pageNumber)}/${pad2(totalPages)} ${footerName}`}
          />
        </View>
      </Page>
    </Document>
  );

  return renderToBuffer(doc);
}

/**
 * Blank form for a checklist template — what an inspection on it will print
 * like, with empty tick boxes and fields. Used by "Visualizar PDF" on the
 * checklist screens.
 */
export function renderChecklistPreviewPdf(template: ChecklistTemplate): Promise<Buffer> {
  const now = new Date();
  const view = {
    ordemServico: {
      id: template.id, numero: 1, status: "rascunho", tipoServico: template.serviceType ?? "outro", modalidade: null,
      clienteNome: "", clienteDocumento: null, clienteContato: null, veiculoPlaca: null, veiculoChassi: null,
      veiculoDescricao: null, inspetorId: null, checklistTemplateId: template.id, agendadaPara: null,
      observacoes: null, prioridade: "normal", filaPosicao: null, createdAt: now, updatedAt: now, inspetorNome: null, checklistNome: template.name,
    },
    laudo: {
      id: template.id, ordemServicoId: template.id, proprietarioNome: null, proprietarioDocumento: null, chassi: null,
      renavam: null, marcaModelo: null, anoFabricacao: null, anoModelo: null, cor: null, especieTipo: null,
      combustivel: null, potenciaCilindrada: null, numLugares: null, carroceria: null, qtdEixos: null, qtdRodas: null,
      taraKg: null, pbtKg: null, cmtKg: null, ambienteTemperatura: null, ambienteUmidade: null, horarios: {},
      createdAt: now, updatedAt: now,
    },
    response: null,
    measurements: [],
    certificates: [],
    signatures: { inspector: null, rt: null },
  } satisfies LaudoView;
  return renderLaudoPdf(view, template, { preview: true });
}
