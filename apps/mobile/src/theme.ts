import type { AnswerValue } from "@inspev/schema";

// Same design language as apps/web (Linear's own published dark tokens — warm
// near-black, hairline borders, one restrained indigo accent — not the stock
// "navy + cyan" AI-dashboard look). Kept in sync by hand: RN can't read the
// web app's CSS custom properties, so these are the same hex/hsl values
// transcribed, in RN's comma hsl() syntax where a token used hsl() on web.
export const colors = {
  bg: "#08090a",
  surface: "#16171c",
  surfaceAlt: "#1e1f25",
  surfaceRaised: "#26272e",
  border: "rgba(255, 255, 255, 0.08)",
  borderStrong: "rgba(255, 255, 255, 0.14)",
  text: "#f7f8f8",
  textMuted: "#9ca3af",
  textFaint: "#6b7280",
  primary: "#5e6ad2",
  primaryMuted: "rgba(94, 106, 210, 0.14)",
  primaryText: "#ffffff",
};

export const radius = { sm: 6, md: 10, lg: 12, xl: 16 };

// Deliberately subtle — never a glow, matching web's "barely there" shadows.
export const shadow = {
  card: {
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  lift: {
    shadowColor: "#000",
    shadowOpacity: 0.4,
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

// Same hues as web's --conforme/--atencao/--nao-conforme/--nao-se-aplica.
export const answerColor: Record<AnswerValue, string> = {
  conforme: "hsl(152, 48%, 42%)",
  atencao: "hsl(36, 78%, 50%)",
  nao_conforme: "hsl(4, 62%, 52%)",
  // Off the severity scale — neutral slate so it reads as "not judged".
  nao_se_aplica: "#6b7280",
};

/** Soft tint behind an unselected answer option, so each option carries its
 * color as a hint before being picked. */
export const answerTint: Record<AnswerValue, string> = {
  conforme: "hsla(152, 48%, 42%, 0.14)",
  atencao: "hsla(36, 78%, 50%, 0.14)",
  nao_conforme: "hsla(4, 62%, 52%, 0.14)",
  nao_se_aplica: "rgba(107, 114, 128, 0.14)",
};
