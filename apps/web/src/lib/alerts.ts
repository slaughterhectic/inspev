import { useEffect, useRef, useState } from "react";
import type { OrdemServicoStatus, OrdemServicoSummary } from "@inspev/schema";

/**
 * Time-aware work-order alerts for the web: a ticking clock for countdowns, a
 * countdown formatter, a short "beep" (Web Audio — no asset needed) and
 * browser notifications (Notification API). Everything degrades silently when
 * notifications aren't permitted.
 */

export const ACTIVE_STATUSES: OrdemServicoStatus[] = ["aberta", "atribuida", "em_inspecao"];

/** Re-renders every `ms` so countdowns stay live. */
export function useNow(ms = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export type CountdownTone = "neutral" | "soon" | "urgent" | "overdue";

/** Minutes until `when` (negative once past) and the urgency tone. */
export function countdown(when: Date, now: Date): { minutes: number; tone: CountdownTone } {
  const minutes = Math.round((when.getTime() - now.getTime()) / 60_000);
  const tone: CountdownTone = minutes < 0 ? "overdue" : minutes <= 15 ? "urgent" : minutes <= 60 ? "soon" : "neutral";
  return { minutes, tone };
}

/** "2d 3h", "1h 25min", "12 min" for a positive span of minutes. */
export function formatSpan(minutes: number): string {
  const m = Math.abs(minutes);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const min = m % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(min).padStart(2, "0")}min`;
  return `${min} min`;
}

let audioCtx: AudioContext | null = null;
/** Two short tones — audible cue for a time alert. */
export function beep(): void {
  try {
    audioCtx ??= new AudioContext();
    const ctx = audioCtx;
    [0, 0.22].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + offset + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.2);
    });
  } catch {
    // Audio blocked until the user interacts with the page — the notification still shows.
  }
}

export function notificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function notify(title: string, body: string, opts: { tag?: string; url?: string; sound?: boolean } = {}): void {
  if (opts.sound !== false) beep();
  if (!notificationsSupported() || Notification.permission !== "granted") return;
  try {
    const n = new Notification(title, { body, tag: opts.tag, icon: "/favicon.png" });
    n.onclick = () => {
      window.focus();
      if (opts.url) window.location.assign(opts.url);
      n.close();
    };
  } catch {
    // Some browsers (Android Chrome) only allow notifications from a service worker.
  }
}

/** Fire-once memory per (OS, alert) so a reload doesn't repeat an alert. */
function alreadyAlerted(key: string): boolean {
  try {
    if (localStorage.getItem(key)) return true;
    localStorage.setItem(key, String(Date.now()));
  } catch {
    // storage blocked — alerts may repeat, acceptable
  }
  return false;
}

const THRESHOLDS = [
  { key: "30", atMinutes: 30, label: (n: string) => `${n} começa em 30 minutos` },
  { key: "5", atMinutes: 5, label: (n: string) => `${n} começa em 5 minutos` },
  { key: "0", atMinutes: 0, label: (n: string) => `${n} está no horário agendado` },
];

/**
 * Watches a work-order list and raises alerts:
 *  - scheduled time approaching (30 min, 5 min, now) for active OSes;
 *  - `onNew`: OS ids that appear after the first load (e.g. newly assigned);
 *  - `onFinished`: OSes that move to aprovada/reprovada while watching.
 * `onAlert` receives each message too, for an in-app toast.
 */
export function useWorkOrderAlerts(
  ordens: OrdemServicoSummary[] | null | undefined,
  opts: {
    notifyNew?: boolean;
    notifyFinished?: boolean;
    onAlert?: (message: string, tone: "info" | "warning" | "success" | "error") => void;
  } = {},
): void {
  const now = useNow(30_000);
  const known = useRef<Map<string, OrdemServicoStatus> | null>(null);
  const onAlertRef = useRef(opts.onAlert);
  onAlertRef.current = opts.onAlert;

  // New / finished work orders.
  useEffect(() => {
    if (!ordens) return;
    const prev = known.current;
    known.current = new Map(ordens.map((o) => [o.id, o.status]));
    if (!prev) return; // first load: just remember
    for (const o of ordens) {
      const label = `OS Nº ${String(o.numero).padStart(6, "0")}`;
      const vehicle = o.veiculoPlaca ?? o.veiculoChassi ?? "";
      const before = prev.get(o.id);
      if (!before && opts.notifyNew) {
        const msg = `${label} · ${vehicle} · ${o.clienteNome}`;
        notify("Nova ordem de serviço", msg, { tag: `new-${o.id}` });
        onAlertRef.current?.(`Nova ordem de serviço — ${msg}`, "info");
      } else if (
        before &&
        before !== o.status &&
        (o.status === "aprovada" || o.status === "reprovada") &&
        opts.notifyFinished
      ) {
        const verdict = o.status === "aprovada" ? "Aprovada" : "Reprovada";
        const msg = `${label} · ${vehicle} — ${verdict}`;
        notify("Inspeção concluída", msg, { tag: `done-${o.id}`, url: `/ordens-servico/${o.id}/laudo` });
        onAlertRef.current?.(`Inspeção concluída — ${msg}`, o.status === "aprovada" ? "success" : "error");
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ordens]);

  // Scheduled-time alerts.
  useEffect(() => {
    for (const o of ordens ?? []) {
      if (!o.agendadaPara || !ACTIVE_STATUSES.includes(o.status)) continue;
      const { minutes } = countdown(new Date(o.agendadaPara), now);
      if (minutes < -30) continue; // long past — nothing useful to say
      const label = `OS Nº ${String(o.numero).padStart(6, "0")}`;
      // The most urgent threshold already crossed; earlier ones are skipped silently.
      const crossed = THRESHOLDS.filter((th) => minutes <= th.atMinutes);
      const current = crossed[crossed.length - 1];
      if (!current) continue;
      const stamp = new Date(o.agendadaPara).getTime();
      if (alreadyAlerted(`inspev-alert:${o.id}:${stamp}:${current.key}`)) continue;
      const msg = `${current.label(label)} · ${o.veiculoPlaca ?? o.veiculoChassi ?? ""} · ${o.clienteNome}`;
      notify("Inspeção agendada", msg, { tag: `sched-${o.id}` });
      onAlertRef.current?.(msg, current.key === "0" ? "error" : "warning");
    }
  }, [ordens, now]);
}
