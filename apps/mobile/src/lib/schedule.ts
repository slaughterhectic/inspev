import { useEffect, useState } from "react";
import type { OrdemServicoSummary } from "@inspev/schema";

/** Urgency of a scheduled OS: neutral >1h away, soon ≤1h, urgent ≤15 min, overdue past. */
export type ScheduleTone = "neutral" | "soon" | "urgent" | "overdue";

export type ScheduleInfo = { label: string; relative: string; tone: ScheduleTone };

const pad = (n: number) => String(n).padStart(2, "0");

function span(totalMin: number): string {
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}min` : `${h}h`;
  return `${m} min`;
}

/** "Agendada: 21/11 14:30" + "em 1h 25min" / "Atrasada há 8 min", with its tone. */
export function scheduleInfo(agendadaPara: Date | string | null | undefined, now: number): ScheduleInfo | null {
  if (!agendadaPara) return null;
  const at = new Date(agendadaPara);
  if (Number.isNaN(at.getTime())) return null;
  const label = `Agendada: ${pad(at.getDate())}/${pad(at.getMonth() + 1)} ${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const diffMin = Math.round((at.getTime() - now) / 60_000);
  if (diffMin < 0) return { label, relative: `Atrasada há ${span(-diffMin)}`, tone: "overdue" };
  const relative = diffMin === 0 ? "agora" : `em ${span(diffMin)}`;
  const tone: ScheduleTone = diffMin <= 15 ? "urgent" : diffMin <= 60 ? "soon" : "neutral";
  return { label, relative, tone };
}

/** Soonest scheduled first; unscheduled after (keeping their original order). */
export function sortBySchedule(ordens: OrdemServicoSummary[]): OrdemServicoSummary[] {
  return ordens
    .map((o, i) => ({ o, i, t: o.agendadaPara ? new Date(o.agendadaPara).getTime() : Number.POSITIVE_INFINITY }))
    .sort((a, b) => a.t - b.t || a.i - b.i)
    .map((x) => x.o);
}

/** Current time that re-renders the caller every `intervalMs` (default 30 s). */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}
