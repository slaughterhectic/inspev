import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { answerColor, colors, fonts } from "../theme";

export function SyncBanner({
  pending,
  online,
  syncing,
  error,
  nextRetryAt,
  onSync,
}: {
  pending: number;
  online: boolean;
  syncing: boolean;
  /** Reason the last push failed, if any — shown so a stuck queue isn't silent. */
  error?: string | null;
  /** Next automatic attempt, if one is scheduled. */
  nextRetryAt?: Date | null;
  onSync: () => void;
}) {
  if (online && pending === 0 && !syncing) return null;
  // Only surface the error once the current attempt settled (not mid-sync).
  const showError = !!error && !syncing && pending > 0;
  return (
    <View style={styles.banner}>
      <View style={styles.row}>
        <View
          style={[
            styles.dot,
            { backgroundColor: showError ? answerColor.nao_conforme : online ? answerColor.conforme : answerColor.atencao },
          ]}
        />
        <Text style={styles.text}>
          {syncing
            ? "Sincronizando…"
            : !online
              ? pending > 0
                ? `Sem conexão · ${pending} aguardando envio — vai enviar sozinho quando a conexão voltar`
                : "Sem conexão — você pode continuar trabalhando"
              : `${pending} ${pending === 1 ? "inspeção" : "inspeções"} aguardando envio`}
        </Text>
        {online && pending > 0 && !syncing && (
          <Pressable onPress={onSync} hitSlop={8} style={styles.action}>
            <Ionicons name="cloud-upload-outline" size={15} color={colors.primary} />
            <Text style={styles.actionText}>Enviar agora</Text>
          </Pressable>
        )}
      </View>
      {showError && (
        <Text style={styles.error}>
          {error}
          {nextRetryAt ? ` · nova tentativa às ${nextRetryAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
    gap: 6,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { flex: 1, color: colors.text, fontSize: 13, fontFamily: fonts.medium },
  action: { flexDirection: "row", alignItems: "center", gap: 4 },
  actionText: { color: colors.primary, fontSize: 13, fontFamily: fonts.bold },
  error: { color: answerColor.nao_conforme, fontSize: 12, fontFamily: fonts.medium },
});
