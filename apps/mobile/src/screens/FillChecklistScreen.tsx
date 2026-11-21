import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import {
  ANSWER_LABELS,
  deriveNumericVerdict,
  formatLimitRange,
  type AnswerValue,
  type ChecklistTemplate,
  type NumericQuestion,
  type OrdemServicoSummary,
  type Question,
} from "@inspev/schema";
import { fetchTemplate, UnauthorizedError, type AuthFailure } from "../lib/api";
import {
  cacheTemplate,
  deleteCachedOrdem,
  deleteDraft,
  getCachedOrdem,
  getCachedTemplate,
  getDraft,
  saveDraft,
  saveLocalResponse,
  type LocalAnswerPhoto,
} from "../lib/offline";
import { isOnline, sync } from "../lib/sync";
import { uuidv4 } from "../lib/uuid";
import { answerColor, answerTint, colors, fonts, shadow } from "../theme";

const ANSWER_ORDER: AnswerValue[] = ["conforme", "atencao", "nao_conforme", "nao_se_aplica"];

type PhotoDraft = { uri: string; mimeType: string };
// `value` is the A/R/NA verdict (null/undefined for texto_livre, which carries
// no judgement). For a numeric question it is *derived* from the typed
// `numberText` against the question's limits; `numberText`/`textValue` are the
// raw inputs, kept as text so partial entries stay editable. `photos` is keyed
// by the question's `photoSlots` array index (zero, one or several per item).
type AnswerDraft = {
  value?: AnswerValue | null;
  numberText?: string;
  textValue?: string;
  note: string;
  photos: Record<number, PhotoDraft>;
};

/** Parse a possibly-partial numeric input into a number, or null when blank/invalid. */
function parseNum(t?: string): number | null {
  if (t == null || t.trim() === "") return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** The verdict a numeric answer should carry given its typed value and limits. */
function numericVerdict(q: NumericQuestion, numberText?: string): AnswerValue | undefined {
  const n = parseNum(numberText);
  if (n == null) return undefined; // nothing valid typed yet → incomplete
  return deriveNumericVerdict(n, q.min, q.max);
}

/** Whether a question has been given an answer at all (kind-aware). */
function isAnswered(q: Question, a: AnswerDraft | undefined): boolean {
  if (!a) return false;
  if (q.kind === "texto_livre") return !!a.textValue?.trim();
  return !!a.value;
}

/** A stage as shown in the fill flow: its questions grouped from the template. */
type StageGroup = { id: string | null; name: string; questions: Question[] };

type StageStatus = "reprovado" | "atencao" | "aprovado" | "incompleto";

const STATUS_COLOR: Record<StageStatus, string> = {
  reprovado: answerColor.nao_conforme,
  atencao: answerColor.atencao,
  aprovado: answerColor.conforme,
  incompleto: colors.textFaint,
};
const STATUS_ICON: Record<StageStatus, keyof typeof Ionicons.glyphMap> = {
  reprovado: "close-circle",
  atencao: "alert-circle",
  aprovado: "checkmark-circle",
  incompleto: "ellipse-outline",
};
const STATUS_LABEL: Record<StageStatus, string> = {
  reprovado: "Reprovada",
  atencao: "Atenção",
  aprovado: "Aprovada",
  incompleto: "Incompleta",
};

/** Items in a stage that require a photo but are still missing one or more
 * slots (N/A items are exempt). Grouped/table questions never carry required
 * photos (the admin group-generator never sets photoSlots on them), so this
 * only looks at flat questions — avoids trapping the operator on a slot the
 * compact table UI has no control for. */
function stageMissingPhotos(questions: Question[], answers: Record<string, AnswerDraft>): Question[] {
  return questions.filter((q) => {
    if (q.groupKey || q.photoSlots.length === 0) return false;
    const a = answers[q.id];
    if (a?.value === "nao_se_aplica") return false;
    const have = a?.photos ?? {};
    return q.photoSlots.some((_, i) => !have[i]);
  });
}

/** Roll a stage's answers up to a single status for its stepper chip. */
function stageStatus(questions: Question[], answers: Record<string, AnswerDraft>): StageStatus {
  const judged = questions.filter((q) => q.kind !== "texto_livre");
  const values = judged.map((q) => answers[q.id]?.value);
  if (values.some((v) => v === "nao_conforme")) return "reprovado";
  if (values.some((v) => v === "atencao")) return "atencao";
  const photosMissing = stageMissingPhotos(questions, answers).length > 0;
  const allAnswered = questions.every((q) => isAnswered(q, answers[q.id]));
  if (!photosMissing && allAnswered && values.every((v) => v === "conforme" || v === "nao_se_aplica")) {
    return "aprovado";
  }
  return "incompleto";
}

/** Stable key for a stage (its id, or its index for a legacy single group). */
const stageKey = (s: StageGroup, i: number): string => s.id ?? `idx-${i}`;

/** Group the template's flat questions into stages (falling back to one group). */
function groupStages(template: ChecklistTemplate): StageGroup[] {
  if (!template.stages || template.stages.length === 0) {
    return [{ id: null, name: template.name, questions: template.questions }];
  }
  const ordered = [...template.stages].sort((a, b) => a.position - b.position);
  const groups: StageGroup[] = ordered.map((s) => ({
    id: s.id,
    name: s.name,
    questions: template.questions.filter((q) => q.stageId === s.id),
  }));
  const orphans = template.questions.filter((q) => !ordered.some((s) => s.id === q.stageId));
  if (orphans.length > 0) groups.push({ id: null, name: "Outras", questions: orphans });
  return groups.filter((g) => g.questions.length > 0);
}

/** Pivot a stage's `groupKey` questions into row×column tables (e.g. a 4-axle
 * tire-tread table) instead of rendering them as separate question cards. */
type QuestionTable = { key: string; rows: string[]; cols: string[]; cells: Map<string, Question> };
function tablesForStage(questions: Question[]): QuestionTable[] {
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
    const cells = new Map<string, Question>();
    for (const q of qs) cells.set(`${q.rowLabel ?? ""}|${q.columnLabel ?? ""}`, q);
    return { key, rows, cols, cells };
  });
}

export function FillChecklistScreen({
  ordemServicoId,
  resumeDraftId,
  onClose,
  onUnauthorized,
}: {
  ordemServicoId: string;
  resumeDraftId?: string;
  onClose: () => void;
  onUnauthorized: (reason: AuthFailure) => void;
}) {
  // The OS drives the fill: it fixes the checklist and the vehicle identity, so
  // the operator can't change either — the vehicle is shown read-only.
  const [ordem, setOrdem] = useState<OrdemServicoSummary | null>(null);
  const [template, setTemplate] = useState<ChecklistTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [stageIndex, setStageIndex] = useState(0);
  const [visited, setVisited] = useState<Set<string>>(new Set());
  const [view, setView] = useState<"overview" | "stage">("overview");
  const [submitting, setSubmitting] = useState(false);
  const startedAt = useRef(new Date());
  const responseId = useRef(resumeDraftId ?? uuidv4());
  const ready = useRef(false);
  const finished = useRef(false);
  const dirty = useRef(false);
  const stageScrollRef = useRef<any>(null);

  useEffect(() => {
    (async () => {
      try {
        const os = await getCachedOrdem(ordemServicoId);
        if (!os) {
          setError("Ordem de serviço não encontrada no aparelho. Sincronize novamente.");
          return;
        }
        if (!os.checklistTemplateId) {
          setError("Esta OS não tem um checklist definido.");
          return;
        }
        setOrdem(os);
        let t = await getCachedTemplate(os.checklistTemplateId);
        if (!t) {
          t = await fetchTemplate(os.checklistTemplateId);
          await cacheTemplate(t);
        }
        // Most conformity items pass, so they start pre-marked "Aprovado"; the
        // operator only flips the exceptions. Numeric/texto_livre items start
        // blank — there's no sensible default, so they read as incomplete.
        const base: Record<string, AnswerDraft> = Object.fromEntries(
          t.questions.map((q) => [
            q.id,
            q.kind === "conformidade" ? { value: "conforme" as AnswerValue, note: "", photos: {} } : { note: "", photos: {} },
          ]),
        );
        if (resumeDraftId) {
          const draft = await getDraft(resumeDraftId);
          if (draft) {
            for (const [qid, a] of Object.entries(draft.answers)) {
              base[qid] = {
                value: a.value ?? undefined,
                numberText: a.numberValue != null ? String(a.numberValue) : "",
                textValue: a.textValue ?? "",
                note: a.note,
                photos: a.photos ?? {},
              };
            }
            startedAt.current = new Date(draft.startedAt);
            const groups = groupStages(t);
            const idx = groups.findIndex((g) => g.id === draft.currentStageId);
            if (idx >= 0) setStageIndex(idx);
            if (draft.visitedStageIds) setVisited(new Set(draft.visitedStageIds));
            dirty.current = true; // a resumed draft is already real
          }
        }
        setAnswers(base);
        setTemplate(t);
        ready.current = true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Falha ao carregar");
      }
    })();
  }, [ordemServicoId, resumeDraftId]);

  const stages = useMemo(() => (template ? groupStages(template) : []), [template]);
  const currentStage = stages[stageIndex];
  const currentTables = useMemo(
    () => (currentStage ? tablesForStage(currentStage.questions) : []),
    [currentStage],
  );
  const currentFlatQuestions = useMemo(
    () => (currentStage ? currentStage.questions.filter((q) => !q.groupKey) : []),
    [currentStage],
  );

  useEffect(() => {
    if (view === "stage") stageScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [stageIndex, view]);

  // Persist progress as a draft whenever anything changes (debounced), so a
  // half-done fill survives the app closing. Skipped once the fill is submitted.
  useEffect(() => {
    if (!ready.current || !template || finished.current || !dirty.current) return;
    const timer = setTimeout(() => {
      void saveDraft({
        id: responseId.current,
        ordemServicoId,
        templateId: template.id,
        templateName: template.name,
        templateVersion: template.version,
        vehiclePlate: ordem?.veiculoPlaca ?? "",
        vehicleChassis: ordem?.veiculoChassi ?? "",
        startedAt: startedAt.current.toISOString(),
        currentStageId: stages[stageIndex]?.id ?? null,
        visitedStageIds: Array.from(visited),
        answers: Object.fromEntries(
          Object.entries(answers).map(([qid, a]) => [
            qid,
            {
              value: a.value ?? undefined,
              numberValue: a.value === "nao_se_aplica" ? null : parseNum(a.numberText),
              textValue: a.textValue ?? null,
              note: a.note,
              photos: a.photos,
            },
          ]),
        ),
      });
    }, 400);
    return () => clearTimeout(timer);
  }, [answers, stageIndex, visited, template, stages, ordem, ordemServicoId]);

  // Android hardware back: from a stage, return to the overview; from the
  // overview, leave to the list.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (view === "stage") {
        setView("overview");
      } else {
        onClose();
      }
      return true;
    });
    return () => sub.remove();
  }, [onClose, view]);

  const draft = useCallback((qid: string): AnswerDraft => answers[qid] ?? { note: "", photos: {} }, [answers]);
  const update = (qid: string, patch: Partial<AnswerDraft>) => {
    dirty.current = true;
    setAnswers((prev) => ({ ...prev, [qid]: { ...(prev[qid] ?? { note: "", photos: {} }), ...patch } }));
  };

  const updateNumber = (q: NumericQuestion, numberText: string) => {
    update(q.id, { numberText, value: numericVerdict(q, numberText) });
  };
  const toggleNa = (q: NumericQuestion) => {
    const a = draft(q.id);
    update(q.id, {
      value: a.value === "nao_se_aplica" ? numericVerdict(q, a.numberText) : "nao_se_aplica",
    });
  };
  /** Table cells cycle through the 4 conformity values on tap — a single tap
   * target stays big enough for field use even in a compact grid. */
  const cycleConformidade = (q: Question) => {
    const a = draft(q.id);
    const i = a.value ? ANSWER_ORDER.indexOf(a.value) : -1;
    update(q.id, { value: ANSWER_ORDER[(i + 1) % ANSWER_ORDER.length] });
  };
  const cycleNumericCell = (q: NumericQuestion, text: string) => {
    update(q.id, { numberText: text, value: numericVerdict(q, text) });
  };

  async function capturePhoto(qid: string, slotIndex: number) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permissão necessária", "Habilite a câmera para anexar fotos.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.5 });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset) return;
    const a = draft(qid);
    update(qid, {
      photos: { ...a.photos, [slotIndex]: { uri: asset.uri, mimeType: asset.mimeType ?? "image/jpeg" } },
    });
  }
  function removePhoto(qid: string, slotIndex: number) {
    const a = draft(qid);
    const { [slotIndex]: _removed, ...rest } = a.photos;
    update(qid, { photos: rest });
  }

  async function onSubmit() {
    if (!template || !ordem) return;
    const incomplete = stages.filter(
      (s) =>
        s.questions.some((q) => !isAnswered(q, draft(q.id))) || stageMissingPhotos(s.questions, answers).length > 0,
    );
    if (incomplete.length > 0) {
      const first = incomplete[0]!;
      const firstNumber = stages.indexOf(first) + 1;
      const rest = incomplete.length - 1;
      enterStage(stages.indexOf(first));
      Alert.alert(
        "Incompleto",
        rest > 0
          ? `Você deve completar a etapa '${firstNumber}. ${first.name}' e mais ${rest} ${rest === 1 ? "etapa" : "etapas"} para enviar.`
          : `Você deve completar a etapa '${firstNumber}. ${first.name}' para enviar.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      finished.current = true;
      await saveLocalResponse({
        id: responseId.current,
        ordemServicoId,
        templateId: template.id,
        templateVersion: template.version,
        vehiclePlate: ordem.veiculoPlaca ?? "",
        vehicleChassis: ordem.veiculoChassi ?? "",
        startedAt: startedAt.current.toISOString(),
        completedAt: new Date().toISOString(),
        answers: template.questions.map((q) => {
          const a = draft(q.id);
          const photos: LocalAnswerPhoto[] = Object.entries(a.photos).map(([idx, photo]) => ({
            slotIndex: Number(idx),
            slotLabel: q.photoSlots[Number(idx)] ?? "foto",
            photo,
          }));
          return {
            questionId: q.id,
            value: q.kind === "texto_livre" ? null : (a.value ?? null),
            numberValue: q.kind === "numerico" && a.value !== "nao_se_aplica" ? parseNum(a.numberText) : null,
            textValue: q.kind === "texto_livre" ? a.textValue?.trim() || null : null,
            note: a.note.trim() || null,
            photos,
          };
        }),
      });
      await deleteDraft(responseId.current);
      await deleteCachedOrdem(ordemServicoId);

      const online = await isOnline();
      let result: Awaited<ReturnType<typeof sync>> = null;
      let syncError: string | null = null;
      if (online) {
        try {
          result = await sync();
          if (result && result.failed > 0 && result.error) syncError = result.error;
        } catch (e) {
          if (e instanceof UnauthorizedError) {
            onUnauthorized(e.reason);
            return;
          }
          syncError = e instanceof Error ? e.message : String(e);
        }
      }
      const sent = !!result && result.failed === 0 && result.synced > 0;
      Alert.alert(
        sent ? "Inspeção enviada" : "Inspeção salva",
        sent
          ? "Registrada e enviada com sucesso."
          : syncError
            ? `Salva no aparelho, mas o envio falhou:\n${syncError}\n\nSerá reenviada na próxima sincronização.`
            : online
              ? "Salva no aparelho — o envio será concluído na próxima sincronização."
              : "Sem conexão — será enviada na próxima sincronização.",
        [{ text: "OK", onPress: onClose }],
      );
    } catch (e) {
      finished.current = false;
      Alert.alert("Erro", e instanceof Error ? e.message : "Não foi possível salvar a inspeção.");
      setSubmitting(false);
    }
  }

  function enterStage(i: number) {
    const s = stages[i];
    if (!s) return;
    setStageIndex(i);
    setView("stage");
    const key = stageKey(s, i);
    setVisited((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  }

  function goNextStage() {
    const s = stages[stageIndex];
    if (!s) return;
    const missing = stageMissingPhotos(s.questions, answers);
    if (missing.length > 0) {
      Alert.alert(
        "Foto obrigatória",
        `Anexe a foto de ${missing.length} ${missing.length === 1 ? "item" : "itens"} desta etapa antes de avançar.`,
      );
      return;
    }
    enterStage(stageIndex + 1);
  }

  if (error) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <Text style={styles.muted}>Erro: {error}</Text>
        <Pressable onPress={onClose} style={styles.linkBtn}>
          <Text style={styles.link}>Voltar</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!template || !currentStage) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  const isLastStage = stageIndex === stages.length - 1;

  // ---- Overview: the stage index shown before (and between) filling ----
  if (view === "overview") {
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="light" />
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={12}>
            <Text style={styles.link}>‹ Voltar</Text>
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {template.name}
          </Text>
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.label}>{ordem?.veiculoPlaca ? "Placa do veículo" : "Chassi do veículo"}</Text>
            <Text style={styles.vehicleValue}>{ordem?.veiculoPlaca || ordem?.veiculoChassi || "—"}</Text>
            {ordem?.clienteNome && <Text style={styles.hint}>Cliente: {ordem.clienteNome}</Text>}
          </View>

          <Text style={styles.sectionTitle}>Etapas</Text>

          {stages.map((s, i) => {
            const seen = visited.has(stageKey(s, i));
            const status = stageStatus(s.questions, answers);
            const color = seen ? STATUS_COLOR[status] : colors.textFaint;
            return (
              <Pressable
                key={s.id ?? i}
                onPress={() => enterStage(i)}
                style={[styles.stageRow, { borderLeftColor: seen ? color : colors.border }]}
              >
                <View
                  style={[
                    styles.stageIcon,
                    { backgroundColor: seen ? answerTint[statusToAnswer(status)] : colors.surfaceAlt },
                  ]}
                >
                  <Ionicons name={seen ? STATUS_ICON[status] : "ellipse-outline"} size={20} color={color} />
                </View>
                <View style={styles.stageInfo}>
                  <Text style={styles.stageName} numberOfLines={1}>
                    {i + 1}. {s.name}
                  </Text>
                  {seen ? (
                    <Text style={styles.stageSub}>
                      <Text style={{ color }}>{STATUS_LABEL[status]}</Text>
                      {` · ${s.questions.length} ${s.questions.length === 1 ? "item" : "itens"}`}
                    </Text>
                  ) : (
                    <Text style={styles.stageSub}>
                      Não iniciada · {s.questions.length} {s.questions.length === 1 ? "item" : "itens"}
                    </Text>
                  )}
                </View>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable onPress={onSubmit} disabled={submitting} style={[styles.submit, submitting && styles.submitDisabled]}>
            {submitting ? <ActivityIndicator color={colors.primaryText} /> : <Text style={styles.submitText}>Enviar inspeção</Text>}
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ---- Stage: fill one stage's questions ----
  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Pressable onPress={() => setView("overview")} hitSlop={12}>
          <Text style={styles.link}>‹ Etapas</Text>
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {stageIndex + 1}. {currentStage.name}
        </Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${((stageIndex + 1) / stages.length) * 100}%` }]} />
        </View>
      </View>

      <ScrollView ref={stageScrollRef} style={styles.scroll} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {currentFlatQuestions.map((q, i) => {
          const a = draft(q.id);
          return (
            <View key={q.id} style={styles.card}>
              <Text style={styles.question}>
                {i + 1}. {q.text}
              </Text>

              {q.kind === "numerico" ? (
                <View style={styles.numericBlock}>
                  <View style={styles.numericRow}>
                    <TextInput
                      value={a.numberText ?? ""}
                      onChangeText={(t) => updateNumber(q, t)}
                      editable={a.value !== "nao_se_aplica"}
                      placeholder="0"
                      keyboardType="decimal-pad"
                      placeholderTextColor={colors.textFaint}
                      style={[styles.input, styles.numericInput, a.value === "nao_se_aplica" && styles.numericDisabled]}
                    />
                    <Text style={styles.unit}>{q.unit}</Text>
                    <Pressable onPress={() => toggleNa(q)} style={[styles.naBtn, a.value === "nao_se_aplica" && styles.naBtnActive]}>
                      <Text style={[styles.naText, a.value === "nao_se_aplica" && styles.naTextActive]}>N/A</Text>
                    </Pressable>
                  </View>
                  <View style={styles.numericMeta}>
                    {formatLimitRange(q.min, q.max, q.unit) && (
                      <Text style={styles.limitHint}>Faixa: {formatLimitRange(q.min, q.max, q.unit)}</Text>
                    )}
                    {a.value && a.value !== "nao_se_aplica" && (
                      <Text style={[styles.verdict, { color: answerColor[a.value] }]}>{ANSWER_LABELS[a.value]}</Text>
                    )}
                  </View>
                </View>
              ) : q.kind === "texto_livre" ? (
                <TextInput
                  value={a.textValue ?? ""}
                  onChangeText={(textValue) => update(q.id, { textValue })}
                  placeholder="Digite a resposta…"
                  placeholderTextColor={colors.textFaint}
                  style={[styles.input, styles.textoLivre]}
                  multiline
                />
              ) : (
                <View style={styles.segment}>
                  {ANSWER_ORDER.map((value) => {
                    const selected = a.value === value;
                    return (
                      <Pressable
                        key={value}
                        onPress={() => update(q.id, { value })}
                        style={[
                          styles.segmentBtn,
                          { borderColor: answerColor[value], backgroundColor: selected ? answerColor[value] : answerTint[value] },
                          selected && styles.segmentBtnSelected,
                        ]}
                      >
                        <Text style={[styles.segmentText, { color: selected ? "#fff" : answerColor[value] }]}>
                          {ANSWER_LABELS[value]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <TextInput
                value={a.note}
                onChangeText={(note) => update(q.id, { note })}
                placeholder="Observação (opcional)"
                placeholderTextColor={colors.textFaint}
                style={[styles.input, styles.note]}
                multiline
              />

              {q.photoSlots.length > 0 && (
                <View style={styles.photoSlots}>
                  {q.photoSlots.map((label, slotIndex) => {
                    const photo = a.photos[slotIndex];
                    return (
                      <View key={slotIndex} style={styles.photoSlot}>
                        {photo ? (
                          <>
                            <Image source={{ uri: photo.uri }} style={styles.thumb} />
                            <Pressable onPress={() => removePhoto(q.id, slotIndex)} style={styles.photoSlotRemove}>
                              <Ionicons name="close-circle" size={18} color={answerColor.nao_conforme} />
                            </Pressable>
                          </>
                        ) : (
                          <Pressable onPress={() => capturePhoto(q.id, slotIndex)} style={styles.photoBtn}>
                            <Ionicons name="camera-outline" size={18} color={colors.textMuted} />
                            <Text style={styles.photoBtnText} numberOfLines={1}>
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
        })}

        {currentTables.map((t) => (
          <View key={t.key} style={styles.card}>
            <Text style={styles.question}>{t.key}</Text>
            <View style={styles.table}>
              <View style={styles.tableRow}>
                <View style={styles.tableHeadCell} />
                {t.cols.map((col) => (
                  <View key={col} style={styles.tableHeadCell}>
                    <Text style={styles.tableHeadText} numberOfLines={1}>
                      {col}
                    </Text>
                  </View>
                ))}
              </View>
              {t.rows.map((row) => (
                <View style={styles.tableRow} key={row}>
                  <View style={styles.tableRowLabelCell}>
                    <Text style={styles.tableRowLabelText} numberOfLines={1}>
                      {row}
                    </Text>
                  </View>
                  {t.cols.map((col) => {
                    const q = t.cells.get(`${row}|${col}`);
                    if (!q) return <View key={col} style={styles.tableCell} />;
                    const a = draft(q.id);
                    if (q.kind === "numerico") {
                      return (
                        <View key={col} style={styles.tableCell}>
                          <TextInput
                            value={a.numberText ?? ""}
                            onChangeText={(text) => cycleNumericCell(q, text)}
                            placeholder="0"
                            keyboardType="decimal-pad"
                            placeholderTextColor={colors.textFaint}
                            style={[
                              styles.tableInput,
                              a.value && { borderColor: answerColor[a.value], color: answerColor[a.value] },
                            ]}
                          />
                        </View>
                      );
                    }
                    return (
                      <Pressable key={col} style={styles.tableCell} onPress={() => cycleConformidade(q)}>
                        <View
                          style={[
                            styles.tableChip,
                            { backgroundColor: a.value ? answerColor[a.value] : colors.surfaceAlt },
                          ]}
                        >
                          <Text style={styles.tableChipText}>{a.value ? ANSWER_LABELS[a.value][0] : "?"}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
            <Text style={styles.hint}>Toque numa célula para marcar o resultado.</Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable onPress={isLastStage ? () => setView("overview") : goNextStage} style={styles.submit}>
          <Text style={styles.submitText}>{isLastStage ? "Voltar às etapas" : "Próxima etapa"}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

/** Maps a stage status to the answer key whose tint we borrow for the status chip. */
function statusToAnswer(status: StageStatus): AnswerValue {
  return status === "reprovado" ? "nao_conforme" : status === "atencao" ? "atencao" : status === "aprovado" ? "conforme" : "nao_se_aplica";
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: "center", justifyContent: "center", gap: 12 },
  header: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 4 },
  headerTitle: { fontSize: 20, fontFamily: fonts.display, color: colors.text },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceAlt, overflow: "hidden", marginTop: 4 },
  progressFill: { height: "100%", borderRadius: 2, backgroundColor: colors.primary },
  scroll: { flex: 1 },
  body: { padding: 16, paddingBottom: 32, gap: 12 },
  sectionTitle: { fontSize: 13, fontFamily: fonts.semibold, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 4 },
  stageRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, ...shadow.card },
  stageIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  stageInfo: { flex: 1, gap: 2 },
  stageName: { fontSize: 15, fontFamily: fonts.semibold, color: colors.text },
  stageSub: { fontSize: 13, fontFamily: fonts.medium, color: colors.textMuted },
  chevron: { fontSize: 22, color: colors.textFaint, fontFamily: fonts.medium },
  card: { backgroundColor: colors.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: colors.border, gap: 10, ...shadow.card },
  label: { fontSize: 13, fontFamily: fonts.semibold, color: colors.textMuted },
  vehicleValue: { fontSize: 24, fontFamily: fonts.bold, color: colors.text, letterSpacing: 1 },
  question: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text },
  input: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, fontFamily: fonts.body, color: colors.text },
  hint: { fontSize: 12, color: colors.textMuted, fontFamily: fonts.medium },
  note: { minHeight: 44 },
  textoLivre: { minHeight: 60 },
  segment: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  segmentBtn: { flexGrow: 1, flexBasis: "47%", paddingVertical: 10, borderRadius: 8, borderWidth: 1.5, alignItems: "center" },
  segmentBtnSelected: shadow.card,
  segmentText: { fontSize: 13, fontFamily: fonts.bold },
  numericBlock: { gap: 8 },
  numericRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  numericInput: { flex: 1, fontSize: 18, fontFamily: fonts.semibold },
  numericDisabled: { opacity: 0.4 },
  unit: { fontSize: 15, fontFamily: fonts.semibold, color: colors.textMuted, minWidth: 32 },
  naBtn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 8, borderWidth: 1.5, borderColor: answerColor.nao_se_aplica, backgroundColor: answerTint.nao_se_aplica },
  naBtnActive: { backgroundColor: answerColor.nao_se_aplica },
  naText: { fontSize: 13, fontFamily: fonts.bold, color: answerColor.nao_se_aplica },
  naTextActive: { color: "#fff" },
  numericMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  limitHint: { fontSize: 12, fontFamily: fonts.medium, color: colors.textMuted },
  verdict: { fontSize: 13, fontFamily: fonts.bold, marginLeft: "auto" },
  photoSlots: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  photoSlot: { position: "relative" },
  photoSlotRemove: { position: "absolute", top: -6, right: -6, backgroundColor: colors.surface, borderRadius: 10 },
  thumb: { width: 64, height: 64, borderRadius: 8, backgroundColor: colors.surfaceAlt },
  photoBtn: { width: 90, height: 64, borderRadius: 8, borderWidth: 1, borderColor: colors.border, borderStyle: "dashed", alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 4 },
  photoBtnText: { color: colors.textMuted, fontFamily: fonts.medium, fontSize: 10, textAlign: "center" },
  linkBtn: { paddingVertical: 6 },
  link: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 15 },
  muted: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.body },
  table: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, overflow: "hidden" },
  tableRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: colors.border },
  tableHeadCell: { flex: 1, minWidth: 64, padding: 8, backgroundColor: colors.surfaceAlt, alignItems: "center", justifyContent: "center" },
  tableHeadText: { fontSize: 11, fontFamily: fonts.semibold, color: colors.textMuted },
  tableRowLabelCell: { flex: 1, minWidth: 64, padding: 8, backgroundColor: colors.surfaceAlt, justifyContent: "center" },
  tableRowLabelText: { fontSize: 12, fontFamily: fonts.semibold, color: colors.text },
  tableCell: { flex: 1, minWidth: 64, padding: 6, alignItems: "center", justifyContent: "center" },
  tableInput: { width: "100%", textAlign: "center", borderWidth: 1, borderColor: colors.border, borderRadius: 6, paddingVertical: 6, fontSize: 13, fontFamily: fonts.semibold, color: colors.text },
  tableChip: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  tableChipText: { color: "#fff", fontFamily: fonts.bold, fontSize: 14 },
  footer: { padding: 16, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg, gap: 12 },
  submit: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 16, alignItems: "center", ...shadow.lift },
  submitDisabled: { opacity: 0.6 },
  submitText: { color: colors.primaryText, fontSize: 16, fontFamily: fonts.bold },
});
