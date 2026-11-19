import type { AnswerValue } from "@inspev/schema";

// IndiaGate Tech — dark brand, translated for React Native (hsl() strings, which
// RN parses with comma syntax). Matches apps/web's CSS token values.
export const colors = {
  bg: "hsl(222, 60%, 8%)",
  surface: "hsl(222, 47%, 12%)",
  surfaceAlt: "hsl(222, 36%, 17%)",
  border: "hsl(215, 28%, 22%)",
  text: "hsl(210, 30%, 96%)",
  textMuted: "hsl(215, 18%, 66%)",
  textFaint: "hsl(215, 18%, 48%)",
  primary: "hsl(187, 95%, 55%)",
  primaryText: "hsl(222, 60%, 9%)",
};

export const fonts = {
  display: "Sora_700Bold",
  displaySemi: "Sora_600SemiBold",
  body: "Manrope_400Regular",
  medium: "Manrope_500Medium",
  semibold: "Manrope_600SemiBold",
  bold: "Manrope_700Bold",
};

export const answerColor: Record<AnswerValue, string> = {
  conforme: "hsl(142, 65%, 48%)",
  atencao: "hsl(38, 92%, 56%)",
  nao_conforme: "hsl(0, 72%, 58%)",
  // Off the severity scale — neutral slate so it reads as "not judged".
  nao_se_aplica: "hsl(215, 16%, 60%)",
};

/** Soft tint behind an unselected answer option, so each option carries its
 * color as a hint before being picked. */
export const answerTint: Record<AnswerValue, string> = {
  conforme: "hsla(142, 65%, 48%, 0.16)",
  atencao: "hsla(38, 92%, 56%, 0.16)",
  nao_conforme: "hsla(0, 72%, 58%, 0.16)",
  nao_se_aplica: "hsla(215, 16%, 60%, 0.16)",
};
