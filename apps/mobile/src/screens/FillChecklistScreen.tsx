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
} from "@inspec/schema";
import { fetchTemplate, UnauthorizedError, type AuthFailure } from "../lib/api";
import {
  cacheTemplate,
  deleteDraft,
  getCachedOrdem,
  getCachedTemplate,
  getDraft,
  saveDraft,
  saveLocalResponse,
} from "../lib/offline";
import { isOnline, sync } from "../lib/sync";
import { uuidv4 } from "../lib/uuid";
import { answerColor, answerTint, colors, fonts } from "../theme";

const ANSWER_ORDER: AnswerValue[] = ["conforme", "atencao", "nao_conforme", "nao_se_aplica"];

type PhotoDraft = { uri: string; mimeType: string };
// `value` is the A/R/NA verdict. For a numeric question it is *derived* from the
// typed `numberText` against the question's limits (or set to nao_se_aplica when
// the operator marks the item N/A); `numberText` is the raw input, kept as text
// so partial entries like "1." stay editable.
type AnswerDraft = { value?: AnswerValue; numberText?: string; note: string; photo?: PhotoDraft };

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

/** Roll a stage's answers up to a single status for its stepper chip. */
function stageStatus(questions: Question[], answers: Record<string, AnswerDraft>): StageStatus {
  const values = questions.map((q) => answers[q.id]?.value);
  if (values.some((v) => v === "nao_conforme")) return "reprovado";
  if (values.some((v) => v === "atencao")) return "atencao";
  // "Aprovada" also requires every mandatory photo to be attached — a stage still
  // missing a required photo (on a non-N/A item) reads as incomplete, not approved.
  const photosMissing = questions.some(
    (q) => q.photoRequired && answers[q.id]?.value !== "nao_se_aplica" && !answers[q.id]?.photo,
  );
  if (!photosMissing && values.every((v) => v === "conforme" || v === "nao_se_aplica")) {
    return "aprovado";
  }
  return "incompleto";
}

/** Stable key for a stage (its id, or its index for a legacy single group). */
const stageKey = (s: StageGroup, i: number): string => s.id ?? `idx-${i}`;

/** Group the template's flat questions into stages (falling back to one group). */
function groupStages(template: ChecklistTemplate): StageGroup[] {
  // A template cached before stages existed has no `stages` — treat as one group.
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
  // Stages the operator has opened at least once — unvisited ones show no status
  // (so a stage that was never reviewed doesn't read as "Aprovada" by default).
  const [visited, setVisited] = useState<Set<string>>(new Set());
  // "overview" lists the stages with their status; "stage" fills one stage.
  const [view, setView] = useState<"overview" | "stage">("overview");
  const [submitting, setSubmitting] = useState(false);
  const startedAt = useRef(new Date());
  // Stable across retries so a re-send dedupes server-side instead of duplicating.
  // When resuming a draft we reuse its id so the same in-progress fill continues.
  const responseId = useRef(resumeDraftId ?? uuidv4());
  // Autosave is gated until the template loaded and any draft was hydrated, so we
  // never clobber a saved draft with the initial empty state.
  const ready = useRef(false);
  const finished = useRef(false);
  // Set once the operator actually touches something, so merely opening a
  // checklist (which starts pre-filled as "Aprovado") doesn't create a draft.
  const dirty = useRef(false);
  // The stage ScrollView is reused across stages, so reset it to the top on
  // each stage change instead of landing mid-list.
  const stageScrollRef = useRef<ScrollView>(null);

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
        // operator only flips the exceptions. Numeric items start blank — there's
        // no sensible default measurement, so they read as incomplete until typed.
        const base: Record<string, AnswerDraft> = Object.fromEntries(
          t.questions.map((q) => [
            q.id,
            q.kind === "numerico" ? { note: "" } : { value: "conforme" as AnswerValue, note: "" },
          ]),
        );
        if (resumeDraftId) {
          const draft = await getDraft(resumeDraftId);
          if (draft) {
            for (const [qid, a] of Object.entries(draft.answers)) {
              const q = t.questions.find((qq) => qq.id === qid);
              if (q?.kind === "numerico") {
                base[qid] = {
                  value: a.value,
                  numberText: a.numberValue != null ? String(a.numberValue) : "",
                  note: a.note,
                  photo: a.photo ?? undefined,
                };
              } else {
                base[qid] = { value: a.value ?? "conforme", note: a.note, photo: a.photo ?? undefined };
              }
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

  // Scroll back to the top whenever the shown stage changes.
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
              value: a.value,
              numberValue: a.value === "nao_se_aplica" ? null : parseNum(a.numberText),
              note: a.note,
              photo: a.photo ?? null,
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

  const draft = useCallback((qid: string): AnswerDraft => answers[qid] ?? { note: "" }, [answers]);
  const update = (qid: string, patch: Partial<AnswerDraft>) => {
    dirty.current = true;
    setAnswers((prev) => ({ ...prev, [qid]: { ...(prev[qid] ?? { note: "" }), ...patch } }));
  };

  // Typing a number re-derives the verdict on the fly; an unparseable/blank entry
  // leaves the verdict undefined so the item still reads as incomplete.
  const updateNumber = (q: NumericQuestion, numberText: string) => {
    update(q.id, { numberText, value: numericVerdict(q, numberText) });
  };
  // Toggle "não se aplica": on → force the NA verdict; off → back to the derived one.
  const toggleNa = (q: NumericQuestion) => {
    const a = draft(q.id);
    update(q.id, {
      value: a.value === "nao_se_aplica" ? numericVerdict(q, a.numberText) : "nao_se_aplica",
    });
  };

  async function capturePhoto(qid: string) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permissão necessária", "Habilite a câmera para anexar fotos.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.5 });
    if (result.canceled) return;
    const asset = result.assets[0];
    update(qid, { photo: { uri: asset.uri, mimeType: asset.mimeType ?? "image/jpeg" } });
  }

  async function onSubmit() {
    if (!template || !ordem) return;
    // The vehicle is fixed by the OS (validated web-side), so there's nothing to
    // check here — go straight to stage completeness. A stage is incomplete when a
    // question is unanswered or a required photo (on a non-N/A item) is missing.
    // Point the operator at the first incomplete stage by its number.
    const incomplete = stages.filter(
      (s) => s.questions.some((q) => !draft(q.id).value) || stageMissingPhotos(s).length > 0,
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
          return {
            questionId: q.id,
            value: a.value!,
            numberValue:
              q.kind === "numerico" && a.value !== "nao_se_aplica" ? parseNum(a.numberText) : null,
            note: a.note.trim() || null,
            photo: a.photo ?? null,
          };
        }),
      });
      // It's now a queued response, not an in-progress draft.
      await deleteDraft(responseId.current);

      // Push now if there's signal; otherwise it stays queued for the next sync.
      // A revoked/expired token surfaces here as a 401 — the inspection is safely
      // saved, so we lock back out to pairing instead of claiming it was sent.
      const online = await isOnline();
      let result: Awaited<ReturnType<typeof sync>> = null;
      let syncError: string | null = null;
      if (online) {
        try {
          result = await sync();
          // A push that reached the server but was rejected reports its reason here.
          if (result && result.failed > 0 && result.error) syncError = result.error;
        } catch (e) {
          if (e instanceof UnauthorizedError) {
            onUnauthorized(e.reason);
            return;
          }
          // A pre-push failure (usually a network error that never reached the
          // API) — surface it instead of silently claiming it was merely queued.
          syncError = e instanceof Error ? e.message : String(e);
        }
      }
      // Only claim it was sent if the push actually confirmed it — otherwise the
      // inspection is merely saved locally (offline, or the push failed/queued).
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

  // Open a stage for filling and mark it visited (so it starts showing status).
  function enterStage(i: number) {
    const s = stages[i];
    if (!s) return;
    setStageIndex(i);
    setView("stage");
    const key = stageKey(s, i);
    setVisited((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  }

  // Items in a stage that require a photo but don't have one (N/A items are
  // exempt — a photo can't be required for something marked not applicable).
  function stageMissingPhotos(s: StageGroup): Question[] {
    return s.questions.filter(
      (q) => q.photoRequired && draft(q.id).value !== "nao_se_aplica" && !draft(q.id).photo,
    );
  }

  // Advancing to the next stage is gated on the current stage's required photos;
  // going back to the overview stays free (handled by the header/overview button).
  function goNextStage() {
    const s = stages[stageIndex];
    if (!s) return;
    const missing = stageMissingPhotos(s);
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

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          {/* Vehicle + client, read-only: fixed by the OS the web assigned. */}
          <View style={styles.card}>
            <Text style={styles.label}>{ordem?.veiculoPlaca ? "Placa do veículo" : "Chassi do veículo"}</Text>
            <Text style={styles.vehicleValue}>{ordem?.veiculoPlaca || ordem?.veiculoChassi || "—"}</Text>
            {ordem?.clienteNome && <Text style={styles.hint}>Cliente: {ordem.clienteNome}</Text>}
          </View>

          <Text style={styles.sectionTitle}>Etapas</Text>

          {stages.map((s, i) => {
            // A stage the operator never opened shows no status indication at all.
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
          <Pressable
            onPress={onSubmit}
            disabled={submitting}
            style={[styles.submit, submitting && styles.submitDisabled]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.primaryText} />
            ) : (
              <Text style={styles.submitText}>Enviar inspeção</Text>
            )}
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
      </View>

      <ScrollView
        ref={stageScrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        {currentStage.questions.map((q, i) => {
          const a = draft(q.id);
          return (
            <View key={q.id} style={styles.card}>
              <Text style={styles.question}>
                {i + 1}. {q.text}
              </Text>
              {q.photoRequired && a.value !== "nao_se_aplica" && (
                <Text style={styles.photoFlag}>Foto obrigatória</Text>
              )}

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
                      style={[
                        styles.input,
                        styles.numericInput,
                        a.value === "nao_se_aplica" && styles.numericDisabled,
                      ]}
                    />
                    <Text style={styles.unit}>{q.unit}</Text>
                    <Pressable
                      onPress={() => toggleNa(q)}
                      style={[styles.naBtn, a.value === "nao_se_aplica" && styles.naBtnActive]}
                    >
                      <Text style={[styles.naText, a.value === "nao_se_aplica" && styles.naTextActive]}>
                        N/A
                      </Text>
                    </Pressable>
                  </View>
                  <View style={styles.numericMeta}>
                    {formatLimitRange(q.min, q.max, q.unit) && (
                      <Text style={styles.limitHint}>Faixa: {formatLimitRange(q.min, q.max, q.unit)}</Text>
                    )}
                    {a.value && a.value !== "nao_se_aplica" && (
                      <Text style={[styles.verdict, { color: answerColor[a.value] }]}>
                        {ANSWER_LABELS[a.value]}
                      </Text>
                    )}
                  </View>
                </View>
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
                          {
                            borderColor: answerColor[value],
                            backgroundColor: selected ? answerColor[value] : answerTint[value],
                          },
                          selected && styles.segmentBtnSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            { color: selected ? "#fff" : answerColor[value] },
                          ]}
                        >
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

              <View style={styles.photoRow}>
                {a.photo ? (
                  <>
                    <Image source={{ uri: a.photo.uri }} style={styles.thumb} />
                    <Pressable onPress={() => capturePhoto(q.id)} style={styles.linkBtn}>
                      <Text style={styles.link}>Trocar foto</Text>
                    </Pressable>
                    <Pressable onPress={() => update(q.id, { photo: undefined })} style={styles.linkBtn}>
                      <Text style={[styles.link, styles.danger]}>Remover</Text>
                    </Pressable>
                  </>
                ) : (
                  <Pressable onPress={() => capturePhoto(q.id)} style={styles.photoBtn}>
                    <Text style={styles.photoBtnText}>＋ Adicionar foto</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          onPress={isLastStage ? () => setView("overview") : goNextStage}
          style={styles.submit}
        >
          <Text style={styles.submitText}>{isLastStage ? "Voltar às etapas" : "Próxima etapa"}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

/** Maps a stage status to the answer key whose tint we borrow for the status chip. */
function statusToAnswer(status: StageStatus): AnswerValue {
  return status === "reprovado"
    ? "nao_conforme"
    : status === "atencao"
      ? "atencao"
      : status === "aprovado"
        ? "conforme"
        : "nao_se_aplica";
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: "center", justifyContent: "center", gap: 12 },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 4,
  },
  headerTitle: { fontSize: 20, fontFamily: fonts.display, color: colors.text },
  scroll: { flex: 1 },
  body: { padding: 16, paddingBottom: 32, gap: 12 },
  sectionTitle: {
    fontSize: 13,
    fontFamily: fonts.semibold,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 4,
  },
  // A stage row in the overview: a status-colored left edge + icon, name and a
  // one-line status/progress summary, tappable to open that stage.
  stageRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
  },
  stageIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  stageInfo: { flex: 1, gap: 2 },
  stageName: { fontSize: 15, fontFamily: fonts.semibold, color: colors.text },
  stageSub: { fontSize: 13, fontFamily: fonts.medium, color: colors.textMuted },
  chevron: { fontSize: 22, color: colors.textFaint, fontFamily: fonts.medium },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  label: { fontSize: 13, fontFamily: fonts.semibold, color: colors.textMuted },
  vehicleValue: { fontSize: 24, fontFamily: fonts.bold, color: colors.text, letterSpacing: 1 },
  question: { fontSize: 16, fontFamily: fonts.semibold, color: colors.text },
  photoFlag: { fontSize: 12, color: answerColor.nao_conforme, fontFamily: fonts.semibold },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    fontFamily: fonts.body,
    color: colors.text,
  },
  inputError: { borderColor: answerColor.nao_conforme },
  hint: { fontSize: 12, color: colors.textMuted, fontFamily: fonts.medium },
  hintError: { color: answerColor.nao_conforme, fontFamily: fonts.semibold },
  note: { minHeight: 44 },
  // Four options wrap into a 2×2 grid so labels like "Reprovado" / "Não se
  // Aplica" stay readable on a phone instead of being squeezed into one row.
  segment: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  segmentBtn: {
    flexGrow: 1,
    flexBasis: "47%",
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: "center",
  },
  segmentBtnSelected: {
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  segmentText: { fontSize: 13, fontFamily: fonts.bold },
  numericBlock: { gap: 8 },
  numericRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  numericInput: { flex: 1, fontSize: 18, fontFamily: fonts.semibold },
  numericDisabled: { opacity: 0.4 },
  unit: { fontSize: 15, fontFamily: fonts.semibold, color: colors.textMuted, minWidth: 32 },
  naBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: answerColor.nao_se_aplica,
    backgroundColor: answerTint.nao_se_aplica,
  },
  naBtnActive: { backgroundColor: answerColor.nao_se_aplica },
  naText: { fontSize: 13, fontFamily: fonts.bold, color: answerColor.nao_se_aplica },
  naTextActive: { color: "#fff" },
  numericMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  limitHint: { fontSize: 12, fontFamily: fonts.medium, color: colors.textMuted },
  verdict: { fontSize: 13, fontFamily: fonts.bold, marginLeft: "auto" },
  photoRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: colors.surfaceAlt },
  photoBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
  },
  photoBtnText: { color: colors.textMuted, fontFamily: fonts.semibold },
  linkBtn: { paddingVertical: 6 },
  link: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 15 },
  danger: { color: answerColor.nao_conforme },
  muted: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.body },
  footer: {
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
    gap: 12,
  },
  submit: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: "center",
  },
  submitDisabled: { opacity: 0.6 },
  submitText: { color: colors.primaryText, fontSize: 16, fontFamily: fonts.bold },
});
