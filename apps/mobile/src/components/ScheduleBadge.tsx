import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { answerColor, answerTint, colors, fonts } from "../theme";
import { scheduleInfo, type ScheduleTone } from "../lib/schedule";

const TONE: Record<ScheduleTone, { color: string; bg: string }> = {
  neutral: { color: colors.textMuted, bg: colors.surfaceAlt },
  soon: { color: answerColor.atencao, bg: answerTint.atencao },
  urgent: { color: answerColor.nao_conforme, bg: answerTint.nao_conforme },
  overdue: { color: answerColor.nao_conforme, bg: answerTint.nao_conforme },
};

/** "Agendada: 21/11 14:30 · em 1h 25min", coloured by urgency. Renders nothing when unscheduled. */
export function ScheduleBadge({ agendadaPara, now }: { agendadaPara: Date | string | null | undefined; now: number }) {
  const info = scheduleInfo(agendadaPara, now);
  if (!info) return null;
  const t = TONE[info.tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      <Ionicons name={info.tone === "overdue" ? "alarm" : "calendar-outline"} size={14} color={t.color} />
      <Text style={[styles.label, { color: info.tone === "neutral" ? colors.text : t.color }]}>{info.label}</Text>
      <Text style={[styles.relative, { color: t.color }]}>· {info.relative}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  label: { fontSize: 12.5, fontFamily: fonts.semibold },
  relative: { fontSize: 12.5, fontFamily: fonts.bold },
});
