import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { OS_STATUS_LABELS, SERVICE_TYPE_LABELS, type OrdemServicoSummary } from "@inspev/schema";
import { getCachedOrdens, listDrafts, type StoredDraft } from "../lib/offline";
import type { SyncState } from "../lib/useSync";
import { SyncBanner } from "../components/SyncBanner";
import { answerColor, answerTint, colors, fonts, shadow } from "../theme";
import { useDialog } from "../components/ui/AppDialog";
import { ScheduleBadge } from "../components/ScheduleBadge";
import { sortBySchedule, useNow } from "../lib/schedule";

const osVehicle = (o: OrdemServicoSummary): string => o.veiculoPlaca || o.veiculoChassi || "—";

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
  const [loading, setLoading] = useState(true);
  const { pending, online, syncing, lastResult, runSync, live, worklistVersion } = sync;
  const dialog = useDialog();
  const now = useNow(30_000);

  const loadCached = useCallback(async () => {
    setOrdens(sortBySchedule(await getCachedOrdens()));
    setDrafts(await listDrafts());
    setLoading(false);
  }, []);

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

  const draftByOs = new Map(drafts.map((d) => [d.draft.ordemServicoId, d.draft.id]));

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
            <Text style={[styles.liveText, live ? { color: answerColor.conforme } : null]}>{live ? "Ao vivo" : "Offline"}</Text>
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

      <SyncBanner pending={pending} online={online} syncing={syncing} error={lastResult?.error} onSync={runSync} />

      {loading ? (
        <ActivityIndicator style={styles.center} size="large" color={colors.primary} />
      ) : (
        <FlatList
          data={ordens}
          keyExtractor={(o) => o.id}
          contentContainerStyle={ordens.length === 0 ? styles.center : styles.list}
          refreshControl={<RefreshControl refreshing={syncing} onRefresh={runSync} />}
          ListEmptyComponent={
            <Text style={styles.muted}>
              {online
                ? "Nenhuma OS atribuída a você. Puxe para atualizar ou escaneie uma OS."
                : "Sem OS salvas. Conecte-se para baixar a lista."}
            </Text>
          }
          renderItem={({ item }) => {
            const started = item.status === "em_inspecao";
            const draftId = draftByOs.get(item.id);
            return (
              <Pressable
                style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
                onPress={() => onPick(item.id, draftId)}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.plate}>{osVehicle(item)}</Text>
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
                {draftId && (
                  <View style={styles.resumeRow}>
                    <Ionicons name="time-outline" size={13} color={colors.primary} />
                    <Text style={styles.resumeText}>Preenchimento em andamento — toque para continuar</Text>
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
  client: { fontSize: 15, fontFamily: fonts.semibold, color: colors.text },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  meta: { color: colors.textMuted, fontSize: 13, fontFamily: fonts.medium, flexShrink: 1 },
  metaDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: colors.textFaint },
  pill: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  pillText: { fontSize: 12, fontFamily: fonts.bold },
  resumeRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4 },
  resumeText: { color: colors.primary, fontSize: 12, fontFamily: fonts.semibold },
});
