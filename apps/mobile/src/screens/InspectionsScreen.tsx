import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { Ionicons } from "@expo/vector-icons";
import { vehicleLabel } from "@inspec/schema";
import {
  deleteDraft,
  deleteResponse,
  getCachedTemplates,
  listAllResponses,
  listDrafts,
  type StoredDraft,
  type StoredResponse,
} from "../lib/offline";
import type { SyncState } from "../lib/useSync";
import { SyncBanner } from "../components/SyncBanner";
import { answerColor, answerTint, colors, fonts } from "../theme";

const fmtDateTime = (iso: string): string => {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} · ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function InspectionsScreen({
  sync,
  onResume,
}: {
  sync: SyncState;
  onResume: (ordemServicoId: string, draftId: string) => void;
}) {
  const [items, setItems] = useState<StoredResponse[]>([]);
  const [drafts, setDrafts] = useState<StoredDraft[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);
  const { pending, online, syncing, lastResult, runSync } = sync;

  const load = useCallback(async () => {
    const [all, inProgress, templates] = await Promise.all([
      listAllResponses(),
      listDrafts(),
      getCachedTemplates(),
    ]);
    setItems(all);
    setDrafts(inProgress);
    setNames(Object.fromEntries(templates.map((t) => [t.id, t.name])));
    setLoaded(true);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  // Reload after a sync finishes so statuses (pending -> enviada) update.
  useEffect(() => {
    if (!syncing) void load();
  }, [syncing, load]);

  // Escape hatch for a queued inspection that can never sync (orphaned
  // template/questions). Only offered for pending items; synced ones are kept.
  const discard = useCallback(
    (item: StoredResponse) => {
      Alert.alert(
        "Descartar inspeção?",
        "Esta inspeção pendente será removida do aparelho e não será enviada. Não dá para desfazer.",
        [
          { text: "Cancelar", style: "cancel" },
          {
            text: "Descartar",
            style: "destructive",
            onPress: async () => {
              await deleteResponse(item.response.id);
              await load();
              await sync.refresh();
            },
          },
        ],
      );
    },
    [load, sync],
  );

  const discardDraft = useCallback(
    (item: StoredDraft) => {
      Alert.alert(
        "Descartar rascunho?",
        "Esta inspeção em andamento será removida do aparelho. Não dá para desfazer.",
        [
          { text: "Cancelar", style: "cancel" },
          {
            text: "Descartar",
            style: "destructive",
            onPress: async () => {
              await deleteDraft(item.draft.id);
              await load();
            },
          },
        ],
      );
    },
    [load],
  );

  return (
    <SafeAreaView style={styles.screen} edges={["top", "left", "right"]}>
      <StatusBar style="light" />
      <Text style={styles.title}>Minhas inspeções</Text>

      <SyncBanner
        pending={pending}
        online={online}
        syncing={syncing}
        error={lastResult?.error}
        onSync={runSync}
      />

      <FlatList
        data={items}
        keyExtractor={(it) => it.response.id}
        contentContainerStyle={items.length === 0 && drafts.length === 0 ? styles.center : styles.list}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={runSync} />}
        ListHeaderComponent={
          drafts.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Em andamento</Text>
              {drafts.map((it) => (
                <DraftCard
                  key={it.draft.id}
                  item={it}
                  onResume={() => onResume(it.draft.ordemServicoId, it.draft.id)}
                  onDiscard={() => discardDraft(it)}
                />
              ))}
              {items.length > 0 && <Text style={styles.sectionTitle}>Concluídas</Text>}
            </View>
          ) : null
        }
        ListEmptyComponent={
          drafts.length === 0 ? (
            <Text style={styles.muted}>{loaded ? "Nenhuma inspeção preenchida ainda." : ""}</Text>
          ) : null
        }
        renderItem={({ item }) => (
          <InspectionCard
            item={item}
            templateName={names[item.response.templateId]}
            onDiscard={item.synced ? undefined : () => discard(item)}
          />
        )}
      />
    </SafeAreaView>
  );
}

function DraftCard({
  item,
  onResume,
  onDiscard,
}: {
  item: StoredDraft;
  onResume: () => void;
  onDiscard: () => void;
}) {
  const { draft } = item;
  const answered = useMemo(
    () => Object.values(draft.answers).filter((a) => a.value).length,
    [draft.answers],
  );

  return (
    <Pressable onPress={onResume} onLongPress={onDiscard} delayLongPress={400} style={styles.card}>
      <View style={styles.cardTop}>
        <Text style={styles.plate}>{vehicleLabel(draft)}</Text>
        <View style={[styles.pill, { backgroundColor: answerTint.atencao }]}>
          <Ionicons name="create-outline" size={13} color={answerColor.atencao} />
          <Text style={[styles.pillText, { color: answerColor.atencao }]}>Em andamento</Text>
        </View>
      </View>
      <Text style={styles.template} numberOfLines={1}>
        {draft.templateName}
      </Text>
      <View style={styles.metaRow}>
        <Text style={styles.meta}>{fmtDateTime(item.updatedAt)}</Text>
        <View style={styles.metaDot} />
        <Text style={styles.meta}>
          {answered} {answered === 1 ? "resposta" : "respostas"}
        </Text>
        <Text style={styles.hint}>· toque para continuar</Text>
      </View>
    </Pressable>
  );
}

function InspectionCard({
  item,
  templateName,
  onDiscard,
}: {
  item: StoredResponse;
  templateName?: string;
  onDiscard?: () => void;
}) {
  const { response, synced } = item;
  const nonConf = useMemo(
    () => response.answers.filter((a) => a.value === "nao_conforme").length,
    [response.answers],
  );
  const approved = nonConf === 0;

  return (
    <Pressable onLongPress={onDiscard} delayLongPress={400} style={styles.card}>
      <View style={styles.cardTop}>
        <Text style={styles.plate}>{vehicleLabel(response)}</Text>
        <StatusPill synced={synced} />
      </View>
      <Text style={styles.template} numberOfLines={1}>
        {templateName ?? "Checklist"}
      </Text>
      <View style={styles.metaRow}>
        <Text style={styles.meta}>{fmtDateTime(response.completedAt)}</Text>
        <View style={styles.metaDot} />
        <Text style={[styles.meta, { color: approved ? answerColor.conforme : answerColor.nao_conforme }]}>
          {approved ? "Aprovado" : `${nonConf} reprov.`}
        </Text>
        {onDiscard && (
          <Text style={styles.hint}>· segure para descartar</Text>
        )}
      </View>
    </Pressable>
  );
}

function StatusPill({ synced }: { synced: boolean }) {
  const color = synced ? answerColor.conforme : answerColor.atencao;
  const tint = synced ? answerTint.conforme : answerTint.atencao;
  return (
    <View style={[styles.pill, { backgroundColor: tint }]}>
      <Ionicons name={synced ? "cloud-done" : "time-outline"} size={13} color={color} />
      <Text style={[styles.pillText, { color }]}>{synced ? "Enviada" : "Pendente"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 16 },
  title: { fontSize: 28, fontFamily: fonts.display, color: colors.text, paddingTop: 16, paddingBottom: 8 },
  list: { paddingBottom: 24 },
  section: { gap: 0 },
  sectionTitle: {
    fontSize: 13,
    fontFamily: fonts.semibold,
    color: colors.textMuted,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
    marginTop: 4,
  },
  center: { flexGrow: 1, alignItems: "center", justifyContent: "center" },
  muted: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.body },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  cardTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  plate: { fontSize: 19, fontFamily: fonts.bold, color: colors.text, letterSpacing: 1 },
  template: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.medium },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  meta: { color: colors.textMuted, fontSize: 13, fontFamily: fonts.medium },
  hint: { color: colors.textFaint, fontSize: 12, fontFamily: fonts.medium },
  metaDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: colors.textFaint },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  pillText: { fontSize: 12, fontFamily: fonts.bold },
});
