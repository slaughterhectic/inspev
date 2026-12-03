import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { minReading, type AnswerValue, type NumericQuestion, type Question } from "@inspev/schema";
import { answerColor, answerTint, colors, fonts } from "../../theme";
import { SHORT_LABEL, type AnswerDraft, type QuestionTable } from "./model";

/**
 * A `groupKey` grid (tyres per axle, compartments…). Conformity cells cycle
 * A → R → NA on tap (long-press = Atenção); numeric cells take the measurement
 * and tint with the derived verdict.
 */

const CYCLE: AnswerValue[] = ["conforme", "nao_conforme", "nao_se_aplica"];

export function nextCycleValue(current: AnswerValue | null | undefined): AnswerValue {
  const i = current ? CYCLE.indexOf(current === "atencao" ? "conforme" : current) : -1;
  return CYCLE[(i + 1) % CYCLE.length]!;
}

export function TableCard({
  table,
  draft,
  onCycle,
  onAttention,
  onNumber,
}: {
  table: QuestionTable;
  draft: (qid: string) => AnswerDraft;
  onCycle: (q: Question) => void;
  onAttention: (q: Question) => void;
  onNumber: (q: NumericQuestion, text: string) => void;
}) {
  const unit = [...table.cells.values()].find((q): q is NumericQuestion => q.kind === "numerico")?.unit;
  if (table.layout === "quadrantes") return <QuadrantCard table={table} unit={unit} draft={draft} onNumber={onNumber} />;
  const grid = (
    <View style={styles.table}>
      <View style={[styles.tr, styles.head]}>
        <View style={[styles.rowLabel, styles.headCell]} />
        {table.cols.map((col) => (
          <View key={col} style={[styles.cell, styles.headCell]}>
            <Text style={styles.headText} numberOfLines={1}>
              {col}
            </Text>
          </View>
        ))}
      </View>
      {table.rows.map((row, ri) => (
        <View key={row} style={[styles.tr, ri === table.rows.length - 1 && { borderBottomWidth: 0 }]}>
          <View style={styles.rowLabel}>
            <Text style={styles.rowLabelText} numberOfLines={2}>
              {row}
            </Text>
          </View>
          {table.cols.map((col) => {
            const q = table.cells.get(`${row}|${col}`);
            if (!q) return <View key={col} style={styles.cell} />;
            const a = draft(q.id);
            if (q.kind === "numerico") {
              return (
                <View key={col} style={styles.cell}>
                  <TextInput
                    value={a.numberText ?? ""}
                    onChangeText={(text) => onNumber(q, text)}
                    placeholder="—"
                    keyboardType="decimal-pad"
                    placeholderTextColor={colors.textFaint}
                    style={[
                      styles.input,
                      a.value && { borderColor: answerColor[a.value], color: answerColor[a.value], backgroundColor: answerTint[a.value] },
                    ]}
                  />
                </View>
              );
            }
            return (
              <Pressable key={col} style={styles.cell} onPress={() => onCycle(q)} onLongPress={() => onAttention(q)}>
                <View style={[styles.chip, a.value ? { backgroundColor: answerColor[a.value] } : styles.chipEmpty]}>
                  <Text style={[styles.chipText, !a.value && { color: colors.textFaint }]}>
                    {a.value ? SHORT_LABEL[a.value] : "–"}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );

  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>{table.key}</Text>
        {unit && <Text style={styles.unit}>{unit}</Text>}
      </View>
      {table.cols.length > 3 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {grid}
        </ScrollView>
      ) : (
        grid
      )}
      <Text style={styles.hint}>Toque para alternar A / R / NA · segure para "atenção".</Text>
    </View>
  );
}

/**
 * `quadrantes` group: one circle per row (tank head, cover…) split into four
 * quadrants, each taking its reading in place — the paper "Grade de inspeção".
 */
const D = 220;
// centre of each quadrant: top-left, top-right, bottom-left, bottom-right
const QW = 64;
const SLOT: Record<number, object> = {
  0: { top: D * 0.3 - 21, left: D * 0.3 - QW / 2 },
  1: { top: D * 0.3 - 21, left: D * 0.7 - QW / 2 },
  2: { top: D * 0.7 - 21, left: D * 0.3 - QW / 2 },
  3: { top: D * 0.7 - 21, left: D * 0.7 - QW / 2 },
};

function QuadrantCard({
  table,
  unit,
  draft,
  onNumber,
}: {
  table: QuestionTable;
  unit: string | undefined;
  draft: (qid: string) => AnswerDraft;
  onNumber: (q: NumericQuestion, text: string) => void;
}) {
  const read = (q: Question | undefined) => {
    if (!q) return null;
    const n = Number((draft(q.id).numberText ?? "").replace(",", "."));
    return draft(q.id).numberText ? n : null;
  };
  const min = minReading([...table.cells.values()].map(read));
  return (
    <View style={styles.card}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>{table.key}</Text>
        {unit && <Text style={styles.unit}>{unit}</Text>}
      </View>
      <View style={styles.circles}>
        {table.rows.map((row) => (
          <View key={row} style={styles.circleBlock}>
            <Text style={styles.circleLabel}>{row}</Text>
            <View style={styles.circle}>
              <View style={styles.hLine} />
              <View style={styles.vLine} />
              {table.cols.slice(0, 4).map((col, i) => {
                const q = table.cells.get(`${row}|${col}`);
                if (!q || q.kind !== "numerico") return null;
                const a = draft(q.id);
                return (
                  <TextInput
                    key={col}
                    accessibilityLabel={`${row} ${col}`}
                    value={a.numberText ?? ""}
                    onChangeText={(text) => onNumber(q, text)}
                    placeholder="—"
                    keyboardType="decimal-pad"
                    placeholderTextColor={colors.textFaint}
                    style={[
                      styles.input,
                      styles.quadInput,
                      SLOT[i],
                      a.value && { borderColor: answerColor[a.value], color: answerColor[a.value], backgroundColor: answerTint[a.value] },
                    ]}
                  />
                );
              })}
            </View>
          </View>
        ))}
      </View>
      <Text style={styles.minText}>
        Espessura mínima encontrada: {min == null ? "—" : `${min.toLocaleString("pt-BR")} ${unit ?? ""}`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  circles: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 16 },
  circleBlock: { alignItems: "center", gap: 6 },
  circleLabel: { fontSize: 12, fontFamily: fonts.bold, color: colors.textMuted, textTransform: "uppercase" },
  circle: { width: D, height: D, borderRadius: D / 2, borderWidth: 2, borderColor: colors.borderStrong, backgroundColor: colors.bg },
  hLine: { position: "absolute", left: 0, right: 0, top: D / 2 - 1, height: 1, backgroundColor: colors.border },
  vLine: { position: "absolute", top: 0, bottom: 0, left: D / 2 - 1, width: 1, backgroundColor: colors.border },
  quadInput: { position: "absolute", width: QW, height: 42 },
  minText: { fontSize: 13, fontFamily: fonts.semibold, color: colors.text, textAlign: "center" },
  card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 10 },
  titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { fontSize: 15, fontFamily: fonts.semibold, color: colors.text, flex: 1 },
  unit: { fontSize: 12, fontFamily: fonts.semibold, color: colors.textMuted },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: "hidden", minWidth: "100%" },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: colors.border },
  head: { backgroundColor: colors.surfaceAlt },
  headCell: { paddingVertical: 6 },
  headText: { fontSize: 11, fontFamily: fonts.bold, color: colors.textMuted, textTransform: "uppercase" },
  rowLabel: { width: 76, padding: 8, justifyContent: "center", backgroundColor: colors.surfaceAlt },
  rowLabelText: { fontSize: 12, fontFamily: fonts.semibold, color: colors.text },
  cell: { flex: 1, minWidth: 70, padding: 6, alignItems: "center", justifyContent: "center" },
  input: { width: "100%", height: 42, textAlign: "center", borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 8, fontSize: 16, fontFamily: fonts.bold, color: colors.text, backgroundColor: colors.bg },
  chip: { minWidth: 44, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  chipEmpty: { borderWidth: 1, borderColor: colors.borderStrong, borderStyle: "dashed" },
  chipText: { color: "#fff", fontFamily: fonts.bold, fontSize: 14 },
  hint: { fontSize: 11, color: colors.textFaint, fontFamily: fonts.medium },
});
