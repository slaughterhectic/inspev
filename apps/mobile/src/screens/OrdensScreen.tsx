import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { OS_STATUS_LABELS, SERVICE_TYPE_LABELS, type OrdemServicoSummary } from "@inspec/schema";
import { getCachedOrdens } from "../lib/offline";
import type { SyncState } from "../lib/useSync";
import { SyncBanner } from "../components/SyncBanner";
import { answerColor, answerTint, colors, fonts } from "../theme";

const osVehicle = (o: OrdemServicoSummary): string => o.veiculoPlaca || o.veiculoChassi || "—";

/**
 * The inspector's worklist: the OSes a web user assigned to this device. Filling
 * is only ever started from here — there's no free checklist picking anymore.
 */
export function OrdensScreen({
  onPick,
  sync,
  inspector,
  onSignOut,
}: {
  onPick: (ordemServicoId: string) => void;
  sync: SyncState;
  inspector: { id: string; name: string };
  onSignOut: () => void;
}) {
  const [ordens, setOrdens] = useState<OrdemServicoSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const { pending, online, syncing, lastResult, runSync } = sync;

  const loadCached = useCallback(async () => {
    setOrdens(await getCachedOrdens());
    setLoading(false);
  }, []);

  function confirmSignOut() {
    Alert.alert(
      "Sair do app?",
      "As inspeções pendentes continuam salvas e serão enviadas quando você parear novamente.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Sair", style: "destructive", onPress: onSignOut },
      ],
    );
  }

  useEffect(() => {
    void loadCached();
  }, [loadCached]);

  // A finished sync may have refreshed the worklist — reload it.
  useEffect(() => {
    if (!syncing) void loadCached();
  }, [syncing, loadCached]);

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.title}>Minhas OS</Text>
        <Pressable style={styles.account} onPress={confirmSignOut} hitSlop={8}>
          <Text style={styles.accountName} numberOfLines={1}>
            {inspector.name}
          </Text>
          <Ionicons name="log-out-outline" size={18} color={colors.textMuted} />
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
                ? "Nenhuma OS atribuída a você. Puxe para atualizar."
                : "Sem OS salvas. Conecte-se para baixar a lista."}
            </Text>
          }
          renderItem={({ item }) => {
            const started = item.status === "em_inspecao";
            return (
              <Pressable
                style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
                onPress={() => onPick(item.id)}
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
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 16,
    paddingBottom: 8,
    gap: 12,
  },
  title: { fontSize: 28, fontFamily: fonts.display, color: colors.text },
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
  list: { paddingBottom: 24 },
  center: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  muted: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.body, textAlign: "center", paddingHorizontal: 24 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  cardPressed: { opacity: 0.6 },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  plate: { fontSize: 19, fontFamily: fonts.bold, color: colors.text, letterSpacing: 1 },
  client: { fontSize: 15, fontFamily: fonts.semibold, color: colors.text },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  meta: { color: colors.textMuted, fontSize: 13, fontFamily: fonts.medium, flexShrink: 1 },
  metaDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: colors.textFaint },
  pill: { borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 },
  pillText: { fontSize: 12, fontFamily: fonts.bold },
});
