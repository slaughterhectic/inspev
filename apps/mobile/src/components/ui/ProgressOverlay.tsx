import { ActivityIndicator, Modal, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { answerColor, colors, fonts, shadow } from "../../theme";

/**
 * Blocking progress card for long operations (submitting an inspection with
 * photos). Shows an ordered step list — done / current / upcoming — and an
 * overall bar, so the screen never looks frozen.
 */
export type ProgressStep = { key: string; label: string };

export function ProgressOverlay({
  visible,
  title,
  steps,
  currentKey,
  detail,
  fraction,
}: {
  visible: boolean;
  title: string;
  steps: ProgressStep[];
  currentKey: string | null;
  /** Extra line under the current step, e.g. "Foto 3 de 7". */
  detail?: string | null;
  /** 0–1 overall progress; falls back to step position. */
  fraction?: number;
}) {
  const idx = Math.max(0, steps.findIndex((s) => s.key === currentKey));
  const pct = Math.min(1, Math.max(0, fraction ?? (steps.length ? idx / steps.length : 0)));
  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={styles.scrim}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.round(pct * 100)}%` }]} />
          </View>
          <Text style={styles.pct}>{Math.round(pct * 100)}%</Text>
          <View style={styles.steps}>
            {steps.map((s, i) => {
              const state = i < idx ? "done" : i === idx ? "current" : "todo";
              return (
                <View key={s.key} style={styles.step}>
                  <View style={styles.stepIcon}>
                    {state === "done" ? (
                      <Ionicons name="checkmark-circle" size={20} color={answerColor.conforme} />
                    ) : state === "current" ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Ionicons name="ellipse-outline" size={18} color={colors.textFaint} />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.stepLabel, state === "todo" && { color: colors.textFaint }, state === "current" && { fontFamily: fonts.bold }]}>
                      {s.label}
                    </Text>
                    {state === "current" && !!detail && <Text style={styles.detail}>{detail}</Text>}
                  </View>
                </View>
              );
            })}
          </View>
          <Text style={styles.hint}>Não feche o aplicativo.</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: "center", justifyContent: "center", padding: 28 },
  card: { width: "100%", maxWidth: 380, backgroundColor: colors.surface, borderRadius: 20, padding: 22, gap: 10, ...shadow.lift },
  title: { fontSize: 18, fontFamily: fonts.display, color: colors.text },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: "hidden", marginTop: 4 },
  fill: { height: "100%", borderRadius: 4, backgroundColor: colors.primary },
  pct: { alignSelf: "flex-end", fontSize: 12, fontFamily: fonts.bold, color: colors.textMuted },
  steps: { gap: 12, marginTop: 4 },
  step: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  stepIcon: { width: 22, alignItems: "center", paddingTop: 1 },
  stepLabel: { fontSize: 14.5, fontFamily: fonts.semibold, color: colors.text },
  detail: { fontSize: 12.5, fontFamily: fonts.medium, color: colors.textMuted, marginTop: 2 },
  hint: { fontSize: 12, fontFamily: fonts.medium, color: colors.textFaint, textAlign: "center", marginTop: 8 },
});
