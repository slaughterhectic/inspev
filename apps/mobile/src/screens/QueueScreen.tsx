import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { OS_STATUS_LABELS, PRIORIDADE_LABELS, SERVICE_TYPE_LABELS, type OrdemServicoSummary } from "@inspev/schema";
import {
  deleteResponse,
  getCachedOrdens,
  getCachedTemplate,
  listDrafts,
  listQueuedResponses,
  reopenAsDraft,
  retryNow,
  type QueuedResponse,
  type StoredDraft,
} from "../lib/offline";
import { getCurrentProgress, onSyncEvent, withLock, type PushProgress } from "../lib/sync";
import type { SyncState } from "../lib/useSync";
import { SyncBanner } from "../components/SyncBanner";
import { answerColor, answerTint, colors, fonts, shadow } from "../theme";
import { useDialog } from "../components/ui/AppDialog";
import { ScheduleBadge } from "../components/ScheduleBadge";
import { sortBySchedule, useNow } from "../lib/schedule";

const osVehicle = (o: OrdemServicoSummary): string => o.veiculoPlaca || o.veiculoChassi || "—";
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Refusals where retrying can't help — the order itself changed on the server. */
const FINAL_CODES = new Set(["os_reassigned", "os_already_inspected", "os_not_found", "os_closed"]);

/**
 * A finished inspection still on the phone: waiting to send (automatic),
 * sending (progress), or refused by the server ("Precisa de atenção").
 */
function QueuedCard({
  item,
  progress,
  online,
  nextRetryAt,
  now,
  onSendNow,
  onView,
  onReopen,
  onRetry,
  onDiscard,
}: {
  item: QueuedResponse;
  progress: PushProgress | null;
  online: boolean;
  nextRetryAt: Date | null;
  now: number;
  onSendNow: () => void;
  onView: () => void;
  onReopen: () => void;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  const o = item.response.ordem;
  const sending = !!progress;
  const attention = item.state === "attention";
  const final = attention && FINAL_CODES.has(item.errorCode ?? "");
  const tone = attention ? answerColor.nao_conforme : sending ? colors.primary : answerColor.atencao;
  const due = item.nextAttemptAt ? new Date(item.nextAttemptAt) : nextRetryAt;
  const mins = due ? Math.max(0, Math.ceil((due.getTime() - now) / 60_000)) : 0;
  const status = attention
    ? item.errorCode === "os_reassigned"
      ? "OS transferida para outro inspetor"
      : "Precisa de atenção"
    : sending
      ? progress.phase === "photos"
        ? `Enviando · foto ${progress.done} de ${progress.total}`
        : "Enviando inspeção…"
      : !online
        ? "Aguardando envio · sem conexão"
        : mins > 0
          ? `Aguardando envio · nova tentativa em ${mins} min`
          : "Aguardando envio";
  const fraction = progress
    ? progress.phase === "photos"
      ? (progress.done / Math.max(progress.total, 1)) * 0.9
      : 0.95
    : 0;
  return (
    <View style={[styles.card, { borderColor: tone, borderLeftWidth: 4 }]}>
      <View style={styles.cardTop}>
        <Text style={styles.plate}>{o ? osVehicle(o) : item.response.vehiclePlate || item.response.vehicleChassis || "—"}</Text>
        <Ionicons
          name={attention ? "alert-circle" : sending ? "cloud-upload" : "time-outline"}
          size={20}
          color={tone}
        />
      </View>
      {o && (
        <Text style={styles.client} numberOfLines={1}>
          OS Nº {String(o.numero).padStart(6, "0")} · {o.clienteNome}
        </Text>
      )}
      <Text style={[styles.queueStatus, { color: tone }]}>{status}</Text>
      {sending && (
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${fraction * 100}%` }]} />
        </View>
      )}
      {attention && item.lastError && <Text style={styles.queueError}>{item.lastError}</Text>}
      {!sending && (
        <View style={styles.queueActions}>
          {!attention && online && <QueueAction icon="cloud-upload-outline" label="Enviar agora" onPress={onSendNow} primary />}
          {attention && !final && <QueueAction icon="refresh" label="Tentar de novo" onPress={onRetry} primary />}
          <QueueAction icon="eye-outline" label="Ver" onPress={onView} />
          {!final && <QueueAction icon="create-outline" label="Voltar a editar" onPress={onReopen} />}
          {attention && <QueueAction icon="trash-outline" label="Descartar" onPress={onDiscard} danger />}
        </View>
      )}
    </View>
  );
}

function QueueAction({
  icon,
  label,
  onPress,
  primary,
  danger,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
}) {
  const color = danger ? answerColor.nao_conforme : primary ? colors.primaryText : colors.primary;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.qBtn, primary && styles.qBtnPrimary, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={icon} size={14} color={color} />
      <Text style={[styles.qBtnText, { color }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * The inspector's home: the queue of OSes assigned to this device, filled
 * automatically on every sync — no scanning needed for this path (the plan's
 * "Path B"). "Escanear OS" offers the QR fast path ("Path A") for an OS that
 * wasn't pre-assigned. Dead-simple by design: one big card per OS, a calm
 * empty state, nothing admin-dense.
 */
export function QueueScreen({
  onPick,
  onScan,
  sync,
  inspector,
  onSignOut,
}: {
  onPick: (ordemServicoId: string, draftId?: string) => void;
  onScan: () => void;
  sync: SyncState;
  inspector: { id: string; name: string };
  onSignOut: () => void;
}) {
  const [ordens, setOrdens] = useState<OrdemServicoSummary[]>([]);
  const [drafts, setDrafts] = useState<StoredDraft[]>([]);
  const [queued, setQueued] = useState<QueuedResponse[]>([]);
  const [draftTotals, setDraftTotals] = useState<Record<string, number>>({});
  const [progress, setProgress] = useState<PushProgress | null>(getCurrentProgress());
  const [loading, setLoading] = useState(true);
  const { pending, attention, online, syncing, lastResult, runSync, live, worklistVersion, nextRetryAt } = sync;
  const dialog = useDialog();
  const now = useNow(30_000);

  const loadCached = useCallback(async () => {
    setOrdens(sortBySchedule(await getCachedOrdens()));
    const ds = await listDrafts();
    setDrafts(ds);
    const totals: Record<string, number> = {};
    for (const { draft } of ds) {
      const t = await getCachedTemplate(draft.templateId);
      if (t) totals[draft.id] = t.questions.length;
    }
    setDraftTotals(totals);
    setQueued(await listQueuedResponses());
    setLoading(false);
  }, []);

  useEffect(() => onSyncEvent("progress", setProgress), []);
  useEffect(() => onSyncEvent("queueChanged", () => void loadCached()), [loadCached]);

  /** "Voltar a editar": back to a draft (same inspection), unless the server already has it. */
  async function reopen(q: QueuedResponse) {
    const ok = await dialog.confirm({
      title: "Voltar a editar?",
      message: "A inspeção sai da fila de envio e volta a ser rascunho. Você precisará assinar de novo ao enviar.",
      confirmLabel: "Editar",
    });
    if (!ok) return;
    // Under the sync lock: waits for any upload in progress, so it can't race one.
    const draft = await withLock(() => reopenAsDraft(q.response.id));
    await loadCached();
    void sync.refresh();
    if (!draft) {
      await dialog.alert("info", "Já enviada", "Esta inspeção já foi recebida pelo escritório e não pode mais ser editada.");
      return;
    }
    onPick(draft.ordemServicoId, draft.id);
  }

  async function discard(q: QueuedResponse) {
    const ok = await dialog.confirm({
      title: "Descartar esta inspeção?",
      message: "As respostas, fotos e a assinatura serão apagadas do aparelho. Isso não pode ser desfeito.",
      confirmLabel: "Descartar",
      destructive: true,
    });
    if (!ok) return;
    await withLock(() => deleteResponse(q.response.id));
    await loadCached();
    void sync.refresh();
  }

  async function retry(q: QueuedResponse) {
    await retryNow(q.response.id);
    await loadCached();
    void runSync({ force: true });
  }

  function view(q: QueuedResponse) {
    const values = q.response.answers.map((a) => a.value);
    const photos = q.response.answers.reduce((n, a) => n + a.photos.length, 0);
    const when = new Date(q.response.completedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    void dialog.alert(
      "info",
      `OS Nº ${q.response.ordem ? String(q.response.ordem.numero).padStart(6, "0") : "—"}`,
      [
        `Concluída em ${when}`,
        `${q.response.answers.length} itens · ${values.filter((v) => v === "conforme" || v === "atencao").length} aprovados · ${values.filter((v) => v === "nao_conforme").length} reprovados · ${values.filter((v) => v === "nao_se_aplica").length} N/A`,
        `${photos} ${photos === 1 ? "foto" : "fotos"} · ${q.response.inspectorSignature ? "assinada no aparelho" : "assinatura cadastrada"}`,
      ].join("\n"),
    );
  }

  async function confirmSignOut() {
    const ok = await dialog.confirm({
      title: "Sair do app?",
      message: "As inspeções pendentes continuam salvas e serão enviadas quando você parear novamente.",
      confirmLabel: "Sair",
      destructive: true,
    });
    if (ok) onSignOut();
  }

  useEffect(() => {
    void loadCached();
  }, [loadCached]);

  // A finished sync (manual or live push) may have refreshed the worklist — reload it.
  useEffect(() => {
    if (!syncing) void loadCached();
  }, [syncing, worklistVersion, loadCached]);

  const draftByOs = new Map(drafts.map((d) => [d.draft.ordemServicoId, d]));

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <StatusBar style="dark" />
      <View style={styles.brandRow}>
        <Image source={require("../../assets/logo.jpg")} style={styles.logo} resizeMode="contain" />
        <Pressable style={styles.account} onPress={confirmSignOut} hitSlop={8}>
          <Text style={styles.accountName} numberOfLines={1}>
            {inspector.name}
          </Text>
          <Ionicons name="log-out-outline" size={18} color={colors.textMuted} />
        </Pressable>
      </View>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Minhas OS</Text>
          <View style={[styles.livePill, live ? styles.livePillOn : null]}>
            <View style={[styles.liveDot, { backgroundColor: live ? answerColor.conforme : colors.textFaint }]} />
            <Text style={[styles.liveText, live ? { color: answerColor.conforme } : null]}>
              {live ? "Ao vivo" : online ? "Conectando" : "Sem conexão"}
            </Text>
          </View>
        </View>
        <Text style={styles.count}>{ordens.length} {ordens.length === 1 ? "OS" : "OS"}</Text>
      </View>

      <View style={styles.actionsRow}>
        <Pressable style={styles.scanBtn} onPress={onScan}>
          <Ionicons name="qr-code-outline" size={20} color={colors.primaryText} />
          <Text style={styles.scanBtnText}>Escanear OS</Text>
        </Pressable>
      </View>

      <SyncBanner
        pending={pending - attention}
        online={online}
        syncing={syncing}
        error={lastResult?.error}
        nextRetryAt={nextRetryAt}
        onSync={() => void runSync({ force: true })}
      />

      {loading ? (
        <ActivityIndicator style={styles.center} size="large" color={colors.primary} />
      ) : (
        <FlatList
          data={ordens}
          keyExtractor={(o) => o.id}
          contentContainerStyle={ordens.length === 0 ? styles.center : styles.list}
          refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void runSync({ force: true })} />}
          ListHeaderComponent={
            queued.length > 0 ? (
              <View style={styles.queueSection}>
                {queued.map((q) => (
                  <QueuedCard
                    key={q.response.id}
                    item={q}
                    progress={progress?.responseId === q.response.id ? progress : null}
                    online={online}
                    nextRetryAt={nextRetryAt}
                    now={now}
                    onSendNow={() => void runSync({ force: true })}
                    onView={() => view(q)}
                    onReopen={() => void reopen(q)}
                    onRetry={() => void retry(q)}
                    onDiscard={() => void discard(q)}
                  />
                ))}
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            queued.length > 0 ? undefined : <Text style={styles.muted}>
              {online
                ? "Nenhuma OS atribuída a você. Puxe para atualizar ou escaneie uma OS."
                : "Sem OS salvas. Conecte-se para baixar a lista."}
            </Text>
          }
          renderItem={({ item, index }) => {
            const started = item.status === "em_inspecao";
            const stored = draftByOs.get(item.id);
            const draftId = stored?.draft.id;
            const draftDone = stored
              ? Object.values(stored.draft.answers).filter((a) => a.value || a.textValue?.trim()).length
              : 0;
            const draftTotal = stored ? draftTotals[stored.draft.id] : undefined;
            return (
              <Pressable
                style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
                onPress={() => onPick(item.id, draftId)}
              >
                <View style={styles.cardTop}>
                  <View style={styles.plateRow}>
                    <View style={styles.posBubble}>
                      <Text style={styles.posText}>{index + 1}</Text>
                    </View>
                    <Text style={styles.plate}>{osVehicle(item)}</Text>
                    {(item.prioridade === "urgente" || item.prioridade === "alta") && (
                      <View
                        style={[
                          styles.prioPill,
                          { backgroundColor: item.prioridade === "urgente" ? answerTint.nao_conforme : answerTint.atencao },
                        ]}
                      >
                        <Text
                          style={[
                            styles.prioText,
                            { color: item.prioridade === "urgente" ? answerColor.nao_conforme : answerColor.atencao },
                          ]}
                        >
                          {PRIORIDADE_LABELS[item.prioridade]}
                        </Text>
                      </View>
                    )}
                  </View>
                  <View style={[styles.pill, { backgroundColor: started ? answerTint.atencao : colors.surfaceAlt }]}>
                    <Text style={[styles.pillText, { color: started ? answerColor.atencao : colors.textMuted }]}>
                      {OS_STATUS_LABELS[item.status]}
                    </Text>
                  </View>
                </View>
                <Text style={styles.client} numberOfLines={1}>
                  {item.clienteNome}
                </Text>
                <ScheduleBadge agendadaPara={item.agendadaPara} now={now} />
                <View style={styles.metaRow}>
                  <Text style={styles.meta}>{SERVICE_TYPE_LABELS[item.tipoServico]}</Text>
                  {item.checklistNome && (
                    <>
                      <View style={styles.metaDot} />
                      <Text style={styles.meta} numberOfLines={1}>
                        {item.checklistNome}
                      </Text>
                    </>
                  )}
                </View>
                {stored && (
                  <View style={styles.resumeRow}>
                    <Ionicons name="document-text-outline" size={13} color={colors.primary} />
                    <Text style={styles.resumeText}>
                      Rascunho · {draftDone}
                      {draftTotal ? `/${draftTotal}` : ""} itens · salvo {fmtTime(stored.updatedAt)} — toque para continuar
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 16 },
  brandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 10, gap: 12 },
  logo: { width: 132, height: 36 },
  count: { color: colors.textMuted, fontSize: 13, fontFamily: fonts.semibold },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 12,
    paddingBottom: 8,
    gap: 12,
  },
  title: { fontSize: 28, fontFamily: fonts.display, color: colors.text },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  livePill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  livePillOn: { borderColor: answerTint.conforme, backgroundColor: answerTint.conforme },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  liveText: { fontSize: 11, fontFamily: fonts.semibold, color: colors.textFaint },
  account: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: 160,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  accountName: { color: colors.text, fontSize: 13, fontFamily: fonts.medium, flexShrink: 1 },
  actionsRow: { marginBottom: 12 },
  scanBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 15,
    ...shadow.card,
  },
  scanBtnText: { color: colors.primaryText, fontSize: 15, fontFamily: fonts.bold },
  list: { paddingBottom: 24 },
  center: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  muted: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.body, textAlign: "center", paddingHorizontal: 24 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
    ...shadow.card,
  },
  cardPressed: { opacity: 0.7, transform: [{ scale: 0.99 }] },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  plate: { fontSize: 19, fontFamily: fonts.bold, color: colors.text, letterSpacing: 1 },
  plateRow: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  posBubble: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  posText: { color: "#fff", fontSize: 12, fontFamily: fonts.bold },
  prioPill: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  prioText: { fontSize: 11, fontFamily: fonts.bold, textTransform: "uppercase" },
  client: { fontSize: 15, fontFamily: fonts.semibold, color: colors.text },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  meta: { color: colors.textMuted, fontSize: 13, fontFamily: fonts.medium, flexShrink: 1 },
  metaDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: colors.textFaint },
  pill: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  pillText: { fontSize: 12, fontFamily: fonts.bold },
  resumeRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4 },
  resumeText: { color: colors.primary, fontSize: 12, fontFamily: fonts.semibold, flexShrink: 1 },
  queueSection: { marginBottom: 4 },
  queueStatus: { fontSize: 13, fontFamily: fonts.bold },
  queueError: { color: colors.textMuted, fontSize: 12, fontFamily: fonts.medium },
  queueActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  qBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  qBtnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  qBtnText: { fontSize: 12, fontFamily: fonts.bold },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: "hidden", marginTop: 2 },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
});
