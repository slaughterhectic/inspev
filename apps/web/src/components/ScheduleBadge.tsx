import { useTranslation } from "react-i18next";
import { CalendarClock } from "lucide-react";
import type { OrdemServicoStatus } from "@inspev/schema";
import { ACTIVE_STATUSES, countdown, formatSpan, useNow, type CountdownTone } from "@/lib/alerts";
import { cn } from "@/lib/utils";

const TONE: Record<CountdownTone, string> = {
  neutral: "border-border text-muted-foreground",
  soon: "border-atencao/40 bg-atencao/10 text-atencao",
  urgent: "border-nao-conforme/50 bg-nao-conforme/12 text-nao-conforme animate-pulse",
  overdue: "border-nao-conforme bg-nao-conforme text-white",
};

/** Scheduled date/time with a live countdown ("em 1h 25min" / "atrasada há 8 min"). */
export function ScheduleBadge({
  when,
  status,
  className,
}: {
  when: Date | string | null;
  status: OrdemServicoStatus;
  className?: string;
}) {
  const { t, i18n } = useTranslation();
  const now = useNow(30_000);
  if (!when) return null;
  const date = new Date(when);
  const active = ACTIVE_STATUSES.includes(status);
  const { minutes, tone } = countdown(date, now);
  const stamp = date.toLocaleString(i18n.language, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  const rel = !active
    ? null
    : minutes < 0
      ? t("schedule.overdue", { span: formatSpan(minutes) })
      : t("schedule.in", { span: formatSpan(minutes) });
  return (
    <span
      title={t("schedule.title")}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums",
        active ? TONE[tone] : TONE.neutral,
        className,
      )}
    >
      <CalendarClock className="size-3" />
      {stamp}
      {rel && <span className="opacity-90">· {rel}</span>}
    </span>
  );
}
