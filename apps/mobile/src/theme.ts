import type { AnswerValue } from "@inspev/schema";

// INSPEV brand: the logo's red (#C44A3A), its green check (#1FA01F) and the
// charcoal/gray gear, on a clean light surface — the logo is designed on white,
// so the app reads as INSPEV instead of a generic dark dashboard. Brand red is
// reserved for chrome and primary actions; the "Reprovado" verdict uses a
// deeper crimson and always carries its R label, so the two never get confused.
export const brand = {
  red: "#C44A3A",
  redDark: "#A33A2C",
  green: "#1FA01F",
  charcoal: "#2B2F36",
  gray: "#8A9099",
};

export const colors = {
  bg: "#F4F5F7",
  surface: "#FFFFFF",
  surfaceAlt: "#EEF0F3",
  surfaceRaised: "#E6E9ED",
  border: "#E2E5EA",
  borderStrong: "#CDD2D9",
  text: "#1C1F24",
  textMuted: "#5F6672",
  textFaint: "#9AA1AB",
  primary: brand.red,
  primaryMuted: "rgba(196, 74, 58, 0.10)",
  primaryText: "#FFFFFF",
  /** Scrim behind dialogs/overlays. */
  scrim: "rgba(20, 22, 26, 0.55)",
};

/** Status-bar content colour for the light theme (camera screens override to light). */
export const statusBarStyle = "dark" as const;

export const radius = { sm: 6, md: 10, lg: 12, xl: 16 };

// Soft, neutral elevation suited to a light surface.
export const shadow = {
  card: {
    shadowColor: "#1C1F24",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  lift: {
    shadowColor: "#1C1F24",
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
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
  conforme: "#1E9A3E",
  atencao: "#D4870B",
  // Deeper, cooler crimson than brand red so "Reprovado" never reads as a button.
  nao_conforme: "#A3172D",
  // Off the severity scale — neutral slate so it reads as "not judged".
  nao_se_aplica: "#6B7280",
};

/** Soft tint behind an unselected answer option / status chip. */
export const answerTint: Record<AnswerValue, string> = {
  conforme: "rgba(30, 154, 62, 0.12)",
  atencao: "rgba(212, 135, 11, 0.14)",
  nao_conforme: "rgba(163, 23, 45, 0.10)",
  nao_se_aplica: "rgba(107, 114, 128, 0.12)",
};
