import { forwardRef, type ComponentRef } from "react";
import { Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { ANSWER_LABELS, formatLimitRange, type AnswerValue, type Question } from "@inspev/schema";
import { answerColor, answerTint, colors, fonts } from "../../theme";
import { missingPhotoCount, type AnswerDraft } from "./model";

/**
 * One checklist item as a compact row: code chip, text, and the answer control
 * on the right. Notes, photos and "Atenção" live in a collapsible detail area
 * so the main list stays scannable.
 */

type Common = {
  question: Question;
  code: string;
  answer: AnswerDraft;
  expanded: boolean;
  onToggleExpanded: () => void;
  onChange: (patch: Partial<AnswerDraft>) => void;
  onCapturePhoto: (slotIndex: number) => void;
  onRemovePhoto: (slotIndex: number) => void;
};

const SEGMENTS: { value: AnswerValue; label: string }[] = [
  { value: "conforme", label: "A" },
  { value: "nao_conforme", label: "R" },
  { value: "nao_se_aplica", label: "NA" },
];

function Segmented({ value, onSelect }: { value: AnswerValue | null | undefined; onSelect: (v: AnswerValue) => void }) {
  return (
    <View style={styles.segment}>
      {SEGMENTS.map((s, i) => {
        // "Atenção" is an approved-with-remark: it lights the A segment in amber.
        const selected = value === s.value || (s.value === "conforme" && value === "atencao");
        const tone = value === "atencao" && s.value === "conforme" ? "atencao" : s.value;
        return (
          <Pressable
            key={s.value}
            onPress={() => onSelect(s.value)}
            onLongPress={s.value === "conforme" ? () => onSelect("atencao") : undefined}
            hitSlop={4}
            style={[
              styles.segmentBtn,
              i > 0 && styles.segmentDivider,
              selected && { backgroundColor: answerColor[tone] },
            ]}
          >
            <Text style={[styles.segmentText, { color: selected ? "#fff" : answerColor[s.value] }]}>
              {s.value === "conforme" && value === "atencao" ? "A*" : s.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function IconToggles({
  question,
  answer,
  expanded,
  onToggleExpanded,
}: Pick<Common, "question" | "answer" | "expanded" | "onToggleExpanded">) {
  const slots = question.photoSlots.length;
  const filled = Object.keys(answer.photos).length;
  const missing = missingPhotoCount(question, answer) > 0;
  const hasNote = !!answer.note.trim();
  return (
    <Pressable onPress={onToggleExpanded} hitSlop={8} style={styles.icons}>
      <Ionicons
        name={hasNote ? "chatbox-ellipses" : "chatbox-ellipses-outline"}
        size={17}
        color={hasNote ? colors.primary : colors.textFaint}
      />
      {slots > 0 && (
        <View style={styles.cameraWrap}>
          <Ionicons name="camera-outline" size={18} color={filled === slots ? answerColor.conforme : colors.textMuted} />
          <Text style={styles.cameraCount}>
            {filled}/{slots}
          </Text>
          {missing && <View style={styles.redDot} />}
        </View>
      )}
      <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={16} color={colors.textFaint} />
    </Pressable>
  );
}

function Details({ question, answer, onChange, onCapturePhoto, onRemovePhoto }: Common) {
  return (
    <View style={styles.details}>
      {question.kind === "conformidade" && (
        <Pressable
          onPress={() => onChange({ value: answer.value === "atencao" ? "conforme" : "atencao" })}
          style={[styles.attention, answer.value === "atencao" && { backgroundColor: answerColor.atencao }]}
        >
          <Ionicons name="alert-circle-outline" size={15} color={answer.value === "atencao" ? "#fff" : answerColor.atencao} />
          <Text style={[styles.attentionText, answer.value === "atencao" && { color: "#fff" }]}>
            Aprovado com atenção
          </Text>
        </Pressable>
      )}
      <TextInput
        value={answer.note}
        onChangeText={(note) => onChange({ note })}
        placeholder="Observação (opcional)"
        placeholderTextColor={colors.textFaint}
        style={[styles.input, styles.note]}
        multiline
      />
      {question.photoSlots.length > 0 && (
        <View style={styles.photoSlots}>
          {question.photoSlots.map((label, slotIndex) => {
            const photo = answer.photos[slotIndex];
            return (
              <View key={slotIndex} style={styles.photoSlot}>
                {photo ? (
                  <>
                    <Image source={{ uri: photo.uri }} style={styles.thumb} />
                    <Pressable onPress={() => onRemovePhoto(slotIndex)} style={styles.photoRemove} hitSlop={6}>
                      <Ionicons name="close-circle" size={18} color={answerColor.nao_conforme} />
                    </Pressable>
                  </>
                ) : (
                  <Pressable onPress={() => onCapturePhoto(slotIndex)} style={styles.photoBtn}>
                    <Ionicons name="camera-outline" size={18} color={colors.textMuted} />
                    <Text style={styles.photoBtnText} numberOfLines={2}>
                      {label}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

function Shell({ code, question, answer, children, ...rest }: Common & { children: React.ReactNode }) {
  const flagged = answer.value === "nao_conforme";
  return (
    <View style={[styles.row, flagged && styles.rowFlagged]}>
      <View style={styles.main}>
        <View style={styles.codeChip}>
          <Text style={styles.codeText}>{code}</Text>
        </View>
        <Text style={styles.text}>{question.text}</Text>
        <IconToggles question={question} answer={answer} expanded={rest.expanded} onToggleExpanded={rest.onToggleExpanded} />
      </View>
      {children}
      {rest.expanded && <Details code={code} question={question} answer={answer} {...rest} />}
    </View>
  );
}

export function ConformidadeRow(props: Common & { onSelect: (v: AnswerValue) => void }) {
  return (
    <Shell {...props}>
      <View style={styles.controlRow}>
        <Text style={styles.controlHint}>
          {props.answer.value ? ANSWER_LABELS[props.answer.value] : "Sem resposta"}
        </Text>
        <Segmented value={props.answer.value} onSelect={props.onSelect} />
      </View>
    </Shell>
  );
}

type NumericProps = Common & {
  onNumber: (text: string) => void;
  onToggleNa: () => void;
  onSubmitNext: () => void;
};

export const NumericRow = forwardRef<ComponentRef<typeof TextInput>, NumericProps>(function NumericRow(props, ref) {
  const { question: q, answer: a } = props;
  if (q.kind !== "numerico") return null;
  const na = a.value === "nao_se_aplica";
  const range = formatLimitRange(q.min, q.max, q.unit);
  return (
    <Shell {...props}>
      <View style={styles.numericRow}>
        <View style={[styles.numericBox, na && styles.disabled, a.value && !na && { borderColor: answerColor[a.value] }]}>
          <TextInput
            ref={ref}
            value={a.numberText ?? ""}
            onChangeText={props.onNumber}
            editable={!na}
            placeholder="—"
            keyboardType="decimal-pad"
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={props.onSubmitNext}
            placeholderTextColor={colors.textFaint}
            style={styles.numericInput}
          />
          <Text style={styles.unit}>{q.unit}</Text>
        </View>
        {a.value && !na ? (
          <View style={[styles.pill, { backgroundColor: answerTint[a.value] }]}>
            <Text style={[styles.pillText, { color: answerColor[a.value] }]}>{ANSWER_LABELS[a.value]}</Text>
          </View>
        ) : null}
        <Pressable onPress={props.onToggleNa} style={[styles.naBtn, na && styles.naBtnActive]}>
          <Text style={[styles.naText, na && { color: "#fff" }]}>NA</Text>
        </Pressable>
      </View>
      {(range || q.instrumentCode) && (
        <Text style={styles.limit}>
          {range ? `Faixa: ${range}` : ""}
          {range && q.instrumentCode ? "  ·  " : ""}
          {q.instrumentCode ? `EIME ${q.instrumentCode}` : ""}
        </Text>
      )}
    </Shell>
  );
});

export function TextoRow(props: Common & { onText: (t: string) => void }) {
  return (
    <Shell {...props}>
      <TextInput
        value={props.answer.textValue ?? ""}
        onChangeText={props.onText}
        placeholder="Digite a resposta…"
        placeholderTextColor={colors.textFaint}
        style={[styles.input, styles.texto]}
        multiline
      />
    </Shell>
  );
}

const styles = StyleSheet.create({
  row: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, gap: 10 },
  rowFlagged: { borderColor: answerColor.nao_conforme },
  main: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  codeChip: { backgroundColor: colors.surfaceAlt, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, minWidth: 40, alignItems: "center" },
  codeText: { fontSize: 11, fontFamily: fonts.bold, color: colors.textMuted },
  text: { flex: 1, fontSize: 15, lineHeight: 20, fontFamily: fonts.medium, color: colors.text },
  icons: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 2 },
  cameraWrap: { flexDirection: "row", alignItems: "center", gap: 2 },
  cameraCount: { fontSize: 11, fontFamily: fonts.semibold, color: colors.textMuted },
  redDot: { position: "absolute", top: -2, left: 13, width: 7, height: 7, borderRadius: 4, backgroundColor: answerColor.nao_conforme },
  controlRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  controlHint: { fontSize: 12, fontFamily: fonts.medium, color: colors.textFaint },
  segment: { flexDirection: "row", borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, overflow: "hidden" },
  segmentBtn: { minWidth: 52, height: 42, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  segmentDivider: { borderLeftWidth: 1, borderLeftColor: colors.borderStrong },
  segmentText: { fontSize: 15, fontFamily: fonts.bold },
  details: { gap: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
  attention: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderWidth: 1, borderColor: answerColor.atencao, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  attentionText: { fontSize: 13, fontFamily: fonts.semibold, color: answerColor.atencao },
  input: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, fontFamily: fonts.body, color: colors.text },
  note: { minHeight: 44 },
  texto: { minHeight: 48 },
  photoSlots: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  photoSlot: { position: "relative" },
  photoRemove: { position: "absolute", top: -6, right: -6, backgroundColor: colors.surface, borderRadius: 10 },
  thumb: { width: 72, height: 72, borderRadius: 8, backgroundColor: colors.surfaceAlt },
  photoBtn: { width: 96, height: 72, borderRadius: 8, borderWidth: 1, borderColor: colors.borderStrong, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 4 },
  photoBtnText: { color: colors.textMuted, fontFamily: fonts.medium, fontSize: 10, textAlign: "center" },
  numericRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  numericBox: { flex: 1, flexDirection: "row", alignItems: "center", borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: 10, backgroundColor: colors.bg, paddingHorizontal: 12, height: 50 },
  numericInput: { flex: 1, fontSize: 22, fontFamily: fonts.bold, color: colors.text, paddingVertical: 0 },
  unit: { fontSize: 14, fontFamily: fonts.semibold, color: colors.textMuted },
  disabled: { opacity: 0.4 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  pillText: { fontSize: 12, fontFamily: fonts.bold },
  naBtn: { height: 50, minWidth: 50, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong },
  naBtnActive: { backgroundColor: answerColor.nao_se_aplica, borderColor: answerColor.nao_se_aplica },
  naText: { fontSize: 14, fontFamily: fonts.bold, color: answerColor.nao_se_aplica },
  limit: { fontSize: 12, fontFamily: fonts.medium, color: colors.textMuted },
});
