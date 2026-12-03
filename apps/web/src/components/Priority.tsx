import { useTranslation } from "react-i18next";
import { ArrowDown, ChevronsUp, ChevronUp, Minus } from "lucide-react";
import { PRIORIDADES, type Prioridade } from "@inspev/schema";
import { cn } from "@/lib/utils";

const TONE: Record<Prioridade, string> = {
  urgente: "border-nao-conforme/40 bg-nao-conforme/15 text-nao-conforme",
  alta: "border-atencao/40 bg-atencao/15 text-atencao",
  normal: "border-border bg-muted text-muted-foreground",
  baixa: "border-border bg-transparent text-muted-foreground",
};
const ICON = { urgente: ChevronsUp, alta: ChevronUp, normal: Minus, baixa: ArrowDown } as const;

/** Work-order priority chip. "Normal" is the default, so it is hidden unless asked for. */
export function PriorityBadge({
  value,
  showNormal = false,
  className,
}: {
  value: Prioridade | undefined;
  showNormal?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const p = value ?? "normal";
  if (p === "normal" && !showNormal) return null;
  const Icon = ICON[p];
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide", TONE[p], className)}
    >
      <Icon className="size-3" />
      {t(`priority.${p}`)}
    </span>
  );
}

/**
 * Compact priority picker for cards. Stops pointer/click events so it can sit
 * inside a draggable, clickable card without starting a drag or opening it.
 */
export function PrioritySelect({
  value,
  onChange,
  disabled,
  className,
}: {
  value: Prioridade | undefined;
  onChange: (p: Prioridade) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const p = value ?? "normal";
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <select
      aria-label={t("priority.label")}
      title={t("priority.label")}
      value={p}
      disabled={disabled}
      onPointerDown={stop}
      onKeyDown={stop}
      onClick={stop}
      onChange={(e) => onChange(e.target.value as Prioridade)}
      className={cn(
        "h-6 cursor-pointer rounded border px-1 text-[10px] font-semibold uppercase tracking-wide focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-default",
        TONE[p],
        className,
      )}
    >
      {PRIORIDADES.map((o) => (
        <option key={o} value={o}>
          {t(`priority.${o}`)}
        </option>
      ))}
    </select>
  );
}
