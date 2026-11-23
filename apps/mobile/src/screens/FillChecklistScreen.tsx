import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import {
  ActivityIndicator,
  BackHandler,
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
import type {
  AnswerValue,
  ChecklistTemplate,
  NewInspectorSignature,
  NumericQuestion,
  OrdemServicoSummary,
  Question,
} from "@inspev/schema";
import { useDialog } from "../components/ui/AppDialog";
import { ProgressOverlay, type ProgressStep } from "../components/ui/ProgressOverlay";
import { SignaturePad } from "../components/SignaturePad";
import { getSession } from "../lib/session";
import { ScheduleBadge } from "../components/ScheduleBadge";
import { useNow } from "../lib/schedule";
import { fetchTemplate, UnauthorizedError, type AuthFailure } from "../lib/api";
import {
  cacheTemplate,
  deleteCachedOrdem,
  deleteDraft,
  getCachedOrdem,
  getCachedTemplate,
  getDraft,
  getLocalOrderState,
  keepDraftPhoto,
  listQueuedResponses,
  saveDraft,
  saveLocalResponse,
  type LocalAnswerPhoto,
} from "../lib/offline";
import { getCurrentProgress, isOnline, onSyncEvent, reportStarted, sync, type PushProgress } from "../lib/sync";
import { uuidv4 } from "../lib/uuid";
import { answerColor, answerTint, colors, fonts, shadow } from "../theme";
import {
  describeMerge,
  emptyDraft,
  groupStages,
  mergeDraftWithTemplate,
  isAnswered,
  itemLabel,
  numericVerdict,
  parseNum,
  stageKey,
  stageMissingPhotos,
  stageProgress,
  stageStatus,
  stageTitle,
  tablesForStage,
  type AnswerDraft,
  type StageStatus,
} from "../components/fill/model";
import { ConformidadeRow, NumericRow, TextoRow } from "../components/fill/ItemRow";
import { TableCard, nextCycleValue } from "../components/fill/TableCard";

const SUBMIT_STEPS: ProgressStep[] = [
  { key: "save", label: "Salvando no aparelho" },
  { key: "connect", label: "Conectando ao servidor" },
  { key: "photos", label: "Enviando fotos" },
  { key: "send", label: "Enviando inspeção" },
  { key: "done", label: "Concluído" },
];

const STATUS_COLOR: Record<StageStatus, string> = {
  reprovado: answerColor.nao_conforme,
  atencao: answerColor.atencao,
  aprovado: answerColor.conforme,
  incompleto: colors.primary,
  vazio: colors.textFaint,
};
const STATUS_ICON: Record<StageStatus, keyof typeof Ionicons.glyphMap> = {
  reprovado: "close-circle",
  atencao: "alert-circle",
  aprovado: "checkmark-circle",
  incompleto: "ellipse-outline",
  vazio: "ellipse-outline",
};
const STATUS_LABEL: Record<StageStatus, string> = {
  reprovado: "Com reprovação",
  atencao: "Aprovada c/ atenção",
  aprovado: "Concluída",
  incompleto: "Em andamento",
  vazio: "Não iniciada",
};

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
  // The OS drives the fill: it fixes the checklist and the vehicle identity.
  const [ordem, setOrdem] = useState<OrdemServicoSummary | null>(null);
  const [template, setTemplate] = useState<ChecklistTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [stageIndex, setStageIndex] = useState(0);
  const [visited, setVisited] = useState<Set<string>>(new Set());
  const [view, setView] = useState<"overview" | "stage">("overview");
  const [submitting, setSubmitting] = useState(false);
  const [signing, setSigning] = useState(false);
  const [sendProgress, setProgress] = useState<{ step: string; detail: string | null; fraction: number } | null>(null);
  const dialog = useDialog();
  const now = useNow(30_000);
  const [ambiente, setAmbiente] = useState({ temperatura: "", umidade: "" });
  const [horarios, setHorarios] = useState<Record<string, string>>({});
  const startedAt = useRef(new Date());
  const responseId = useRef(resumeDraftId ?? uuidv4());
  const ready = useRef(false);
  const finished = useRef(false);
  const dirty = useRef(false);
  /** This fill came back from the send queue ("Voltar a editar"). */
  const reopened = useRef(false);
  const stageScrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const numericRefs = useRef<Record<string, ComponentRef<typeof TextInput> | null>>({});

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
        // One inspection per order: never open a second fill while one waits
        // to send, and continue the existing draft rather than start over.
        const local = await getLocalOrderState(ordemServicoId);
        if (local.kind === "queued") {
          setError("Esta OS já foi preenchida e está aguardando envio. Veja em Minhas OS.");
          return;
        }
        let draftId = resumeDraftId;
        if (local.kind === "draft" && local.draftId !== resumeDraftId) {
          draftId = local.draftId;
          responseId.current = local.draftId;
        }
        setOrdem(os);
        void reportStarted(ordemServicoId);
        let t = await getCachedTemplate(os.checklistTemplateId);
        if (!t) {
          t = await fetchTemplate(os.checklistTemplateId);
          await cacheTemplate(t);
        }
        // Every item starts unanswered so progress counts are honest; the
        // stage's "Marcar restantes como Aprovado" covers the common all-pass case.
        const base: Record<string, AnswerDraft> = Object.fromEntries(t.questions.map((q) => [q.id, emptyDraft()]));
        if (draftId) {
          const draft = await getDraft(draftId);
          if (draft) {
            for (const [qid, a] of Object.entries(draft.answers)) {
              base[qid] = {
                value: a.value ?? undefined,
                numberText: a.numberValue != null ? String(a.numberValue) : "",
                textValue: a.textValue ?? "",
                note: a.note ?? "",
                photos: a.photos ?? {},
              };
            }
            startedAt.current = new Date(draft.startedAt);
            reopened.current = !!draft.reopened;
            const idx = groupStages(t).findIndex((g) => g.id === draft.currentStageId);
            if (idx >= 0) setStageIndex(idx);
            if (draft.visitedStageIds) setVisited(new Set(draft.visitedStageIds));
            if (draft.ambiente) setAmbiente(draft.ambiente);
            if (draft.horarios) setHorarios(draft.horarios);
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
  const currentTables = useMemo(() => (currentStage ? tablesForStage(currentStage.questions) : []), [currentStage]);
  const currentFlat = useMemo(
    () => (currentStage ? currentStage.questions.filter((q) => !q.groupKey) : []),
    [currentStage],
  );

  useEffect(() => {
    if (view === "stage") stageScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [stageIndex, view]);

  // Persist progress as a draft (debounced) so a half-done fill survives the app closing.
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
        ambiente,
        horarios,
        ...(reopened.current ? { reopened: true } : {}),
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
  }, [answers, stageIndex, visited, ambiente, horarios, template, stages, ordem, ordemServicoId]);

  /** Saves the current progress as a draft right away (the debounced autosave also runs). */
  const saveDraftNow = useCallback(async () => {
    if (!template || finished.current) return;
    await saveDraft({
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
      ambiente,
      horarios,
      ...(reopened.current ? { reopened: true } : {}),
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
  }, [template, ordemServicoId, ordem, stages, stageIndex, visited, ambiente, horarios, answers]);

  async function onSaveDraft() {
    dirty.current = true;
    await saveDraftNow();
    dialog.toast("Rascunho salvo ✓", "success");
  }

  /**
   * Leaving mid-fill: progress is never lost silently — ask whether to keep it
   * as a draft (the default) or throw it away.
   */
  const requestLeave = useCallback(async () => {
    const touched = Object.values(answers).some((a) => a.value || a.textValue?.trim() || a.numberText?.trim() || Object.keys(a.photos).length > 0);
    if (!touched || finished.current) {
      onClose();
      return;
    }
    const choice = await dialog.show({
      variant: "confirm",
      title: "Sair da inspeção?",
      message: "Seu preenchimento fica salvo como rascunho e você continua depois de onde parou.",
      buttons: [
        { label: "Salvar rascunho e sair", value: "save", style: "primary" },
        { label: "Continuar preenchendo", value: "stay", style: "cancel" },
        { label: "Descartar rascunho", value: "discard", style: "destructive" },
      ],
    });
    if (choice === "save") {
      dirty.current = true;
      await saveDraftNow();
      onClose();
    } else if (choice === "discard") {
      const sure = await dialog.confirm({
        title: "Descartar rascunho?",
        message: "Todas as respostas e fotos desta inspeção serão apagadas do aparelho.",
        confirmLabel: "Descartar",
        destructive: true,
      });
      if (!sure) return;
      finished.current = true; // stop the autosave from re-creating it
      await deleteDraft(responseId.current, { photos: true });
      onClose();
    }
  }, [answers, dialog, onClose, saveDraftNow]);

  // Android back: stage → overview → leave (asking about the draft).
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (view === "stage") setView("overview");
      else void requestLeave();
      return true;
    });
    return () => sub.remove();
  }, [requestLeave, view]);

  // The office edited this checklist while it's being filled: the sync layer
  // re-downloaded it — merge the answers into the new version, keeping what fits.
  const templateRef = useRef(template);
  templateRef.current = template;
  const answersRef = useRef(answers);
  answersRef.current = answers;
  useEffect(
    () =>
      onSyncEvent("templateUpdated", async ({ templateId, version }) => {
        const current = templateRef.current;
        if (!current || current.id !== templateId || version <= current.version || finished.current) return;
        const fresh = await getCachedTemplate(templateId);
        if (!fresh || fresh.version <= current.version) return;
        const { answers: merged, summary } = mergeDraftWithTemplate(current, fresh, answersRef.current);
        setAnswers(merged);
        setTemplate(fresh);
        setStageIndex((i) => Math.min(i, Math.max(groupStages(fresh).length - 1, 0)));
        dirty.current = true;
        dialog.toast(`Checklist atualizado pelo escritório — ${describeMerge(summary)}`, "info");
      }),
    [dialog],
  );

  const draft = useCallback((qid: string): AnswerDraft => answers[qid] ?? emptyDraft(), [answers]);
  const update = (qid: string, patch: Partial<AnswerDraft>) => {
    dirty.current = true;
    setAnswers((prev) => ({ ...prev, [qid]: { ...(prev[qid] ?? emptyDraft()), ...patch } }));
  };
  const toggleExpanded = (qid: string) => setExpanded((prev) => ({ ...prev, [qid]: !prev[qid] }));

  const selectValue = (q: Question, value: AnswerValue) => {
    update(q.id, { value });
    // A failed item is when a note/photo matters most — open its details.
    if (value === "nao_conforme") setExpanded((prev) => ({ ...prev, [q.id]: true }));
  };
  const updateNumber = (q: NumericQuestion, numberText: string) => {
    const value = numericVerdict(q, numberText);
    update(q.id, { numberText, value });
    if (value === "nao_conforme") setExpanded((prev) => (prev[q.id] ? prev : { ...prev, [q.id]: true }));
  };
  const toggleNa = (q: NumericQuestion) => {
    const a = draft(q.id);
    update(q.id, { value: a.value === "nao_se_aplica" ? numericVerdict(q, a.numberText) : "nao_se_aplica" });
  };
  const focusNextNumeric = (fromId: string) => {
    const numerics = currentFlat.filter((q) => q.kind === "numerico");
    const next = numerics[numerics.findIndex((q) => q.id === fromId) + 1];
    if (next) numericRefs.current[next.id]?.focus();
    else numericRefs.current[fromId]?.blur();
  };
  const markRemainingApproved = () => {
    if (!currentStage) return;
    const pending = currentStage.questions.filter((q) => q.kind === "conformidade" && !draft(q.id).value);
    if (pending.length === 0) return;
    dirty.current = true;
    setAnswers((prev) => {
      const next = { ...prev };
      for (const q of pending) next[q.id] = { ...(prev[q.id] ?? emptyDraft()), value: "conforme" };
      return next;
    });
  };

  async function capturePhoto(qid: string, slotIndex: number) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      void dialog.alert("warning", "Permissão necessária", "Habilite a câmera nas configurações do aparelho para anexar fotos.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.5 });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset) return;
    const kept = await keepDraftPhoto(responseId.current, qid, slotIndex, { uri: asset.uri, mimeType: asset.mimeType ?? "image/jpeg" });
    setAnswers((prev) => {
      const a = prev[qid] ?? emptyDraft();
      return { ...prev, [qid]: { ...a, photos: { ...a.photos, [slotIndex]: kept } } };
    });
    dirty.current = true;
  }
  function removePhoto(qid: string, slotIndex: number) {
    const { [slotIndex]: _removed, ...rest } = draft(qid).photos;
    update(qid, { photos: rest });
  }

  const incompleteStages = useMemo(
    () =>
      stages.filter(
        (s) =>
          s.questions.some((q) => !isAnswered(q, answers[q.id])) || stageMissingPhotos(s.questions, answers).length > 0,
      ),
    [stages, answers],
  );

  async function onSubmit() {
    if (!template || !ordem) return;
    if (incompleteStages.length > 0) {
      const first = incompleteStages[0]!;
      const idx = stages.indexOf(first);
      const rest = incompleteStages.length - 1;
      const go = await dialog.show({
        variant: "warning",
        title: "Inspeção incompleta",
        message:
          rest > 0
            ? `Complete a etapa ${idx + 1}. ${stageTitle(first.name)} e mais ${rest} ${rest === 1 ? "etapa" : "etapas"} para enviar.`
            : `Complete a etapa ${idx + 1}. ${stageTitle(first.name)} para enviar.`,
        buttons: [
          { label: "Agora não", value: "cancel", style: "cancel" },
          { label: "Ir para a etapa", value: "go", style: "primary" },
        ],
      });
      if (go === "go") enterStage(idx);
      return;
    }

    // Signature: the one registered on the web (server falls back to it when
    // none is sent), or drawn now. Without a registered one, drawing is required.
    if (getSession()?.inspector.hasSignature) {
      const choice = await dialog.show({
        variant: "confirm",
        title: "Assinar a inspeção",
        message: "Use a assinatura cadastrada no painel ou assine agora com o dedo.",
        buttons: [
          { label: "Usar assinatura cadastrada", value: "saved", style: "primary" },
          { label: "Assinar agora", value: "draw", style: "cancel" },
          { label: "Cancelar", value: "cancel", style: "cancel" },
        ],
      });
      if (choice === "saved") return void submitWith(null);
      if (choice !== "draw") return;
    }
    setSigning(true);
  }

  async function submitWith(signature: NewInspectorSignature | null) {
    if (!template || !ordem) return;
    setSigning(false);
    setSubmitting(true);
    setProgress({ step: "save", detail: null, fraction: 0.05 });
    try {
      finished.current = true;
      await saveLocalResponse({
        id: responseId.current,
        ordemServicoId,
        ordem,
        templateName: template.name,
        visitedStageIds: Array.from(visited),
        ...(reopened.current ? { reopened: true } : {}),
        templateId: template.id,
        templateVersion: template.version,
        vehiclePlate: ordem.veiculoPlaca ?? "",
        vehicleChassis: ordem.veiculoChassi ?? "",
        startedAt: startedAt.current.toISOString(),
        completedAt: new Date().toISOString(),
        ambiente: { temperatura: parseNum(ambiente.temperatura), umidade: parseNum(ambiente.umidade) },
        horarios,
        ...(signature
          ? {
              inspectorSignature: {
                path: signature.path ?? "",
                width: signature.width,
                height: signature.height,
                signedAt: new Date(signature.signedAt).toISOString(),
              },
            }
          : {}),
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
      if (!online) {
        setProgress(null);
        await dialog.show({
          variant: "success",
          title: "Inspeção salva no aparelho",
          message: "Sem conexão agora — ela será enviada automaticamente quando houver conexão.",
          buttons: [{ label: "OK", style: "primary" }],
          dismissable: false,
        });
        onClose();
        return;
      }

      setProgress({ step: "connect", detail: null, fraction: 0.15 });
      // Upload progress comes from the sync layer (single-flight: if a
      // background sync is already running, this waits and then sends).
      const onProgress = (p: PushProgress | null) => {
        if (!p || p.responseId !== responseId.current) return;
        if (p.phase === "photos") {
          setProgress({
            step: "photos",
            detail: `Foto ${p.done} de ${p.total}`,
            fraction: 0.2 + 0.65 * (p.total ? p.done / p.total : 1),
          });
        } else {
          setProgress({ step: "send", detail: null, fraction: 0.9 });
        }
      };
      const unsubscribe = onSyncEvent("progress", onProgress);
      onProgress(getCurrentProgress());
      let syncError: string | null = null;
      try {
        await sync({ force: true });
      } catch (e) {
        if (e instanceof UnauthorizedError) {
          unsubscribe();
          setProgress(null);
          onUnauthorized(e.reason);
          return;
        }
        syncError = e instanceof Error ? e.message : String(e);
      } finally {
        unsubscribe();
      }
      // What happened to *this* inspection: gone from the queue = the server has it.
      const mine = (await listQueuedResponses()).find((q) => q.response.id === responseId.current);
      setProgress({ step: "done", detail: null, fraction: 1 });
      setProgress(null);
      const num = String(ordem.numero).padStart(6, "0");
      if (!mine) {
        await dialog.show({
          variant: "success",
          title: "Inspeção enviada",
          message: `OS Nº ${num} registrada e enviada com sucesso.`,
          buttons: [{ label: "Concluir", style: "primary" }],
          dismissable: false,
        });
      } else if (mine.state === "attention") {
        await dialog.show({
          variant: "error",
          title: mine.errorCode === "os_reassigned" ? "OS transferida para outro inspetor" : "Envio recusado",
          message: `${mine.lastError ?? "O servidor recusou esta inspeção."}\n\nEla ficou salva no aparelho em "Precisa de atenção" — lá você pode tentar de novo ou descartar.`,
          buttons: [{ label: "OK", style: "primary" }],
          dismissable: false,
        });
      } else {
        await dialog.show({
          variant: "warning",
          title: "Salva no aparelho",
          message: `${syncError ?? mine.lastError ?? "Conexão instável"} — ela será enviada automaticamente assim que a conexão voltar. Você pode continuar trabalhando.`,
          buttons: [{ label: "OK", style: "primary" }],
          dismissable: false,
        });
      }
      onClose();
    } catch (e) {
      finished.current = false;
      setProgress(null);
      setSubmitting(false);
      await dialog.alert("error", "Não foi possível salvar", e instanceof Error ? e.message : "Tente novamente.");
    }
  }

  function enterStage(i: number) {
    const s = stages[i];
    if (!s) return;
    setStageIndex(i);
    setView("stage");
    // Stage start time for the laudo's "horário de inspeção", stamped on first entry.
    const label = `Etapa ${String(i + 1).padStart(2, "0")}`;
    setHorarios((h) => {
      if (h[label]) return h;
      const d = new Date();
      dirty.current = true;
      return { ...h, [label]: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` };
    });
    const key = stageKey(s, i);
    setVisited((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  }

  function goNextStage() {
    const s = stages[stageIndex];
    if (!s) return;
    const missing = stageMissingPhotos(s.questions, answers);
    if (missing.length > 0) {
      for (const q of missing) setExpanded((prev) => ({ ...prev, [q.id]: true }));
      void dialog.alert(
        "warning",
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

  // ---- Overview ----
  if (view === "overview") {
    const all = template.questions;
    const done = all.filter((q) => isAnswered(q, answers[q.id])).length;
    const pct = all.length ? done / all.length : 0;
    const values = all.map((q) => answers[q.id]?.value);
    const nA = values.filter((v) => v === "conforme" || v === "atencao").length;
    const nR = values.filter((v) => v === "nao_conforme").length;
    const nNA = values.filter((v) => v === "nao_se_aplica").length;
    const complete = incompleteStages.length === 0;
    return (
      <SafeAreaView style={styles.screen}>
        <StatusBar style="dark" />
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <Pressable onPress={() => void requestLeave()} hitSlop={12} style={styles.backRow}>
              <Ionicons name="chevron-back" size={18} color={colors.primary} />
              <Text style={styles.link}>Ordens</Text>
            </Pressable>
            <Pressable onPress={() => void onSaveDraft()} hitSlop={8} style={styles.draftBtn}>
              <Ionicons name="save-outline" size={15} color={colors.primary} />
              <Text style={styles.draftBtnText}>Salvar rascunho</Text>
            </Pressable>
          </View>
          <Text style={styles.headerTitle} numberOfLines={2}>
            {template.name}
          </Text>
          {template.sourceForm && <Text style={styles.headerSub}>{template.sourceForm}</Text>}
        </View>

        <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
          <View style={styles.summary}>
            <View style={styles.summaryTop}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.label}>{ordem?.veiculoPlaca ? "Placa" : "Chassi"}</Text>
                <Text style={styles.vehicleValue}>{ordem?.veiculoPlaca || ordem?.veiculoChassi || "—"}</Text>
                {ordem?.clienteNome && (
                  <Text style={styles.hint} numberOfLines={1}>
                    {ordem.clienteNome}
                  </Text>
                )}
                <ScheduleBadge agendadaPara={ordem?.agendadaPara} now={now} />
              </View>
              <View style={styles.pctBadge}>
                <Text style={styles.pctText}>{Math.round(pct * 100)}%</Text>
                <Text style={styles.pctSub}>
                  {done}/{all.length}
                </Text>
              </View>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${pct * 100}%` }]} />
            </View>
            <View style={styles.counts}>
              <Count label="Aprovados" value={nA} color={answerColor.conforme} />
              <Count label="Reprovados" value={nR} color={answerColor.nao_conforme} />
              <Count label="N/A" value={nNA} color={answerColor.nao_se_aplica} />
            </View>
          </View>

          <View style={styles.ambient}>
            <View style={styles.ambientHead}>
              <Ionicons name="thermometer-outline" size={16} color={colors.textMuted} />
              <Text style={styles.ambientTitle}>Condições ambientais</Text>
            </View>
            <View style={styles.ambientRow}>
              {(["temperatura", "umidade"] as const).map((k) => (
                <View key={k} style={styles.ambientField}>
                  <TextInput
                    value={ambiente[k]}
                    onChangeText={(v) => {
                      dirty.current = true;
                      setAmbiente((a) => ({ ...a, [k]: v }));
                    }}
                    keyboardType="decimal-pad"
                    placeholder={k === "temperatura" ? "Temperatura" : "Umidade"}
                    placeholderTextColor={colors.textFaint}
                    style={styles.ambientInput}
                  />
                  <Text style={styles.ambientUnit}>{k === "temperatura" ? "°C" : "%"}</Text>
                </View>
              ))}
            </View>
          </View>

          <Text style={styles.sectionTitle}>Etapas</Text>
          {stages.map((s, i) => {
            const status = stageStatus(s.questions, answers);
            const p = stageProgress(s.questions, answers);
            const color = STATUS_COLOR[status];
            return (
              <Pressable key={s.id ?? i} onPress={() => enterStage(i)} style={styles.stageRow}>
                <View style={[styles.stageNum, { borderColor: color }]}>
                  {status === "aprovado" || status === "reprovado" || status === "atencao" ? (
                    <Ionicons name={STATUS_ICON[status]} size={22} color={color} />
                  ) : (
                    <Text style={[styles.stageNumText, { color }]}>{i + 1}</Text>
                  )}
                </View>
                <View style={styles.stageInfo}>
                  <Text style={styles.stageName} numberOfLines={1}>
                    {stageTitle(s.name)}
                  </Text>
                  <View style={styles.stageMeta}>
                    <Text style={[styles.stageSub, { color }]}>{STATUS_LABEL[status]}</Text>
                    <Text style={styles.stageSub}>
                      {p.done}/{p.total}
                    </Text>
                  </View>
                  <View style={styles.miniTrack}>
                    <View style={[styles.miniFill, { width: `${(p.done / Math.max(p.total, 1)) * 100}%`, backgroundColor: color }]} />
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.footer}>
          <Pressable
            onPress={onSubmit}
            disabled={submitting}
            style={[styles.submit, !complete && styles.submitPending, submitting && styles.submitDisabled]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.primaryText} />
            ) : (
              <Text style={[styles.submitText, !complete && { color: colors.textMuted }]}>
                {complete ? "Enviar inspeção" : `Enviar inspeção · faltam ${all.length - done}`}
              </Text>
            )}
          </Pressable>
        </View>
        <SignaturePad
          visible={signing}
          signerName={getSession()?.inspector.name ?? ""}
          onCancel={() => setSigning(false)}
          onConfirm={(sig) => void submitWith(sig)}
        />
        <ProgressOverlay
          visible={!!sendProgress}
          title="Enviando inspeção"
          steps={SUBMIT_STEPS}
          currentKey={sendProgress?.step ?? null}
          detail={sendProgress?.detail}
          fraction={sendProgress?.fraction}
        />
      </SafeAreaView>
    );
  }

  // ---- Stage ----
  const progress = stageProgress(currentStage.questions, answers);
  const pendingConf = currentStage.questions.filter((q) => q.kind === "conformidade" && !draft(q.id).value).length;
  const isFirst = stageIndex === 0;
  const isLast = stageIndex === stages.length - 1;
  const rowCommon = (q: Question, i: number) => ({
    question: q,
    code: itemLabel(q, stageIndex, i),
    answer: draft(q.id),
    expanded: !!expanded[q.id],
    onToggleExpanded: () => toggleExpanded(q.id),
    onChange: (patch: Partial<AnswerDraft>) => update(q.id, patch),
    onCapturePhoto: (slot: number) => capturePhoto(q.id, slot),
    onRemovePhoto: (slot: number) => removePhoto(q.id, slot),
  });

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <Pressable onPress={() => setView("overview")} hitSlop={12} style={styles.backRow}>
            <Ionicons name="chevron-back" size={18} color={colors.primary} />
            <Text style={styles.link}>Etapas</Text>
          </Pressable>
          <View style={styles.backRow}>
            <Text style={styles.stageCounter}>
              Etapa {stageIndex + 1} de {stages.length}
            </Text>
            <Pressable onPress={() => void onSaveDraft()} hitSlop={8} style={[styles.draftBtn, { marginLeft: 8 }]}>
              <Ionicons name="save-outline" size={15} color={colors.primary} />
            </Pressable>
          </View>
        </View>
        <Text style={styles.headerTitle} numberOfLines={2}>
          {stageTitle(currentStage.name)}
        </Text>
        <View style={styles.headerRow}>
          <Text style={styles.hint}>
            {progress.done}/{progress.total} respondidos
          </Text>
          {pendingConf > 0 && (
            <Pressable onPress={markRemainingApproved} style={styles.quickBtn} hitSlop={6}>
              <Ionicons name="checkmark-done" size={15} color={answerColor.conforme} />
              <Text style={styles.quickText}>Marcar restantes como Aprovado</Text>
            </Pressable>
          )}
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${(progress.done / Math.max(progress.total, 1)) * 100}%` }]} />
        </View>
      </View>

      <ScrollView ref={stageScrollRef} style={styles.scroll} contentContainerStyle={styles.stageBody} keyboardShouldPersistTaps="handled">
        {currentFlat.map((q, i) => {
          const common = rowCommon(q, i);
          if (q.kind === "numerico") {
            return (
              <NumericRow
                key={q.id}
                ref={(el) => {
                  numericRefs.current[q.id] = el;
                }}
                {...common}
                onNumber={(text) => updateNumber(q, text)}
                onToggleNa={() => toggleNa(q)}
                onSubmitNext={() => focusNextNumeric(q.id)}
              />
            );
          }
          if (q.kind === "texto_livre") {
            return <TextoRow key={q.id} {...common} onText={(textValue) => update(q.id, { textValue })} />;
          }
          return <ConformidadeRow key={q.id} {...common} onSelect={(v) => selectValue(q, v)} />;
        })}

        {currentTables.map((t) => (
          <TableCard
            key={t.key}
            table={t}
            draft={draft}
            onCycle={(q) => update(q.id, { value: nextCycleValue(draft(q.id).value) })}
            onAttention={(q) => update(q.id, { value: "atencao" })}
            onNumber={updateNumber}
          />
        ))}
      </ScrollView>

      <View style={[styles.footer, styles.footerRow]}>
        <Pressable
          onPress={() => enterStage(stageIndex - 1)}
          disabled={isFirst}
          style={[styles.secondaryBtn, isFirst && styles.submitDisabled]}
        >
          <Ionicons name="chevron-back" size={18} color={colors.text} />
          <Text style={styles.secondaryText}>Anterior</Text>
        </Pressable>
        <Pressable onPress={isLast ? () => setView("overview") : goNextStage} style={[styles.submit, styles.flex]}>
          <Text style={styles.submitText}>{isLast ? "Concluir" : "Próxima"}</Text>
          {!isLast && <Ionicons name="chevron-forward" size={18} color={colors.primaryText} />}
        </Pressable>
      </View>
        <SignaturePad
          visible={signing}
          signerName={getSession()?.inspector.name ?? ""}
          onCancel={() => setSigning(false)}
          onConfirm={(sig) => void submitWith(sig)}
        />
        <ProgressOverlay
          visible={!!sendProgress}
          title="Enviando inspeção"
          steps={SUBMIT_STEPS}
          currentKey={sendProgress?.step ?? null}
          detail={sendProgress?.detail}
          fraction={sendProgress?.fraction}
        />
    </SafeAreaView>
  );
}

function Count({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={[styles.count, { backgroundColor: answerTint.nao_se_aplica }]}>
      <Text style={[styles.countValue, { color }]}>{value}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { alignItems: "center", justifyContent: "center", gap: 12 },
  flex: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.border, gap: 6 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  draftBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  draftBtnText: { color: colors.primary, fontSize: 12, fontFamily: fonts.semibold },
  backRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  headerTitle: { fontSize: 20, fontFamily: fonts.display, color: colors.text },
  headerSub: { fontSize: 12, fontFamily: fonts.semibold, color: colors.textMuted },
  stageCounter: { fontSize: 12, fontFamily: fonts.semibold, color: colors.textMuted },
  quickBtn: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: answerColor.conforme, backgroundColor: answerTint.conforme, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  quickText: { fontSize: 12, fontFamily: fonts.bold, color: answerColor.conforme },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceAlt, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 2, backgroundColor: colors.primary },
  scroll: { flex: 1 },
  body: { padding: 16, paddingBottom: 32, gap: 10 },
  stageBody: { padding: 12, paddingBottom: 32, gap: 8 },
  summary: { backgroundColor: colors.surface, borderRadius: 14, padding: 16, borderWidth: 1, borderColor: colors.border, gap: 12, ...shadow.card },
  summaryTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  ambient: { backgroundColor: colors.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border, gap: 10 },
  ambientHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  ambientTitle: { fontSize: 13, fontFamily: fonts.semibold, color: colors.textMuted },
  ambientRow: { flexDirection: "row", gap: 10 },
  ambientField: { flex: 1, flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.bg, paddingRight: 12 },
  ambientInput: { flex: 1, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, fontFamily: fonts.semibold, color: colors.text },
  ambientUnit: { fontSize: 14, fontFamily: fonts.semibold, color: colors.textMuted },
  pctBadge: { width: 72, height: 72, borderRadius: 36, borderWidth: 3, borderColor: colors.primary, alignItems: "center", justifyContent: "center" },
  pctText: { fontSize: 18, fontFamily: fonts.bold, color: colors.text },
  pctSub: { fontSize: 11, fontFamily: fonts.medium, color: colors.textMuted },
  counts: { flexDirection: "row", gap: 8 },
  count: { flex: 1, borderRadius: 10, paddingVertical: 8, alignItems: "center" },
  countValue: { fontSize: 18, fontFamily: fonts.bold },
  countLabel: { fontSize: 11, fontFamily: fonts.medium, color: colors.textMuted },
  sectionTitle: { fontSize: 13, fontFamily: fonts.semibold, color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5, marginTop: 6 },
  stageRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: colors.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.border },
  stageNum: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  stageNumText: { fontSize: 15, fontFamily: fonts.bold },
  stageInfo: { flex: 1, gap: 4 },
  stageName: { fontSize: 15, fontFamily: fonts.semibold, color: colors.text },
  stageMeta: { flexDirection: "row", justifyContent: "space-between" },
  stageSub: { fontSize: 12, fontFamily: fonts.medium, color: colors.textMuted },
  miniTrack: { height: 3, borderRadius: 2, backgroundColor: colors.surfaceAlt, overflow: "hidden" },
  miniFill: { height: "100%", borderRadius: 2 },
  label: { fontSize: 12, fontFamily: fonts.semibold, color: colors.textMuted },
  vehicleValue: { fontSize: 24, fontFamily: fonts.bold, color: colors.text, letterSpacing: 1 },
  hint: { fontSize: 12, color: colors.textMuted, fontFamily: fonts.medium },
  linkBtn: { paddingVertical: 6 },
  link: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 15 },
  muted: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.body },
  footer: { padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg },
  footerRow: { flexDirection: "row", gap: 10 },
  submit: { flexDirection: "row", gap: 4, backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 15, alignItems: "center", justifyContent: "center", ...shadow.lift },
  submitPending: { backgroundColor: colors.surfaceAlt, shadowOpacity: 0, elevation: 0 },
  submitDisabled: { opacity: 0.45 },
  submitText: { color: colors.primaryText, fontSize: 16, fontFamily: fonts.bold },
  secondaryBtn: { flexDirection: "row", alignItems: "center", gap: 2, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, paddingHorizontal: 16, paddingVertical: 15 },
  secondaryText: { color: colors.text, fontSize: 15, fontFamily: fonts.semibold },
});
