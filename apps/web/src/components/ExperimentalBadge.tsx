import { FlaskConical } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export interface ExperimentalBadgeProps {
  size?: "xs" | "sm" | "md";
  variant?: "pill" | "subtle" | "dot";
  showText?: boolean;
  text?: string;
  className?: string;
  tooltip?: string;
}

export function ExperimentalBadge({
  size = "xs",
  variant = "pill",
  showText = true,
  text,
  className,
  tooltip,
}: ExperimentalBadgeProps) {
  const { t } = useTranslation();

  const resolvedTooltip = tooltip ?? t("common.experimentalTooltip");

  if (variant === "dot") {
    return (
      <span
        title={resolvedTooltip}
        aria-label={resolvedTooltip}
        className={cn(
          "inline-block size-1.5 shrink-0 rounded-full bg-amber-400 ring-2 ring-sidebar",
          className,
        )}
      />
    );
  }

  const defaultText = size === "xs" ? t("common.experimentalShort") : t("common.experimental");
  const resolvedText = text ?? defaultText;

  const sizeClasses = {
    xs: "h-[18px] px-1.5 gap-1 text-[10px] tracking-wide",
    sm: "h-5 px-2 gap-1.5 text-[11px] tracking-normal",
    md: "h-6 px-2.5 gap-1.5 text-xs tracking-normal",
  }[size];

  const iconSizes = {
    xs: "size-2.5",
    sm: "size-3",
    md: "size-3.5",
  }[size];

  const variantClasses = {
    pill: "bg-amber-500/10 text-amber-400 border border-amber-500/25 shadow-xs",
    subtle: "bg-amber-500/8 text-amber-400/90 border border-amber-500/15",
  }[variant === "subtle" ? "subtle" : "pill"];

  return (
    <span
      title={resolvedTooltip}
      aria-label={resolvedTooltip}
      className={cn(
        "inline-flex items-center justify-center shrink-0 font-medium select-none rounded-full whitespace-nowrap",
        sizeClasses,
        variantClasses,
        className,
      )}
    >
      <FlaskConical className={cn(iconSizes, "shrink-0")} strokeWidth={2.2} />
      {showText && <span>{resolvedText}</span>}
    </span>
  );
}
