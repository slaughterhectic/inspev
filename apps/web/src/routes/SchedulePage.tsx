import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlarmClock, CalendarDays, ClipboardCheck, Columns3, Inbox, Loader, Sun } from "lucide-react";
import { listOrdens } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useLiveUpdates } from "@/lib/live";
import { ACTIVE_STATUSES } from "@/lib/alerts";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AgendaPage } from "@/routes/AgendaPage";
import { DistributionPage } from "@/routes/DistributionPage";
import { cn } from "@/lib/utils";

/**
 * "Agendar e atribuir": one place to plan field work — a week calendar
 * (drag to reschedule / reassign) and a distribution board (drag from the
 * queue into an inspector's column). The view lives in `?view=` so links and
 * reloads keep it.
 */
type View = "calendario" | "quadro";

export function SchedulePage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const view: View = params.get("view") === "quadro" ? "quadro" : "calendario";
  const ordensQ = useAsync(listOrdens, []);
  useLiveUpdates(ordensQ.reload, ["ordens-servico", "responses"]);

  const stats = useMemo(() => {
    const os = (ordensQ.data ?? []).filter((o) => ACTIVE_STATUSES.includes(o.status));
    const now = Date.now();
    const today = new Date().toDateString();
    return {
      queue: os.filter((o) => !o.inspetorId).length,
      assigned: os.filter((o) => o.status === "atribuida").length,
      inProgress: os.filter((o) => o.status === "em_inspecao").length,
      today: os.filter((o) => o.agendadaPara && new Date(o.agendadaPara).toDateString() === today).length,
      late: os.filter((o) => o.agendadaPara && new Date(o.agendadaPara).getTime() < now).length,
    };
  }, [ordensQ.data]);

  const tiles = [
    { key: "queue", icon: Inbox, value: stats.queue, tone: stats.queue > 0 ? "text-primary" : "" },
    { key: "assigned", icon: ClipboardCheck, value: stats.assigned, tone: "" },
    { key: "inProgress", icon: Loader, value: stats.inProgress, tone: stats.inProgress > 0 ? "text-atencao" : "" },
    { key: "today", icon: Sun, value: stats.today, tone: "" },
    { key: "late", icon: AlarmClock, value: stats.late, tone: stats.late > 0 ? "text-nao-conforme" : "" },
  ] as const;

  return (
    <div className="animate-in space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("schedule.pageTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("schedule.pageSubtitle")}</p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {tiles.map(({ key, icon: Icon, value, tone }) => (
          <div key={key} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5">
            <Icon className={cn("size-4 shrink-0 text-muted-foreground", tone)} />
            <div className="min-w-0">
              <p className={cn("text-lg font-bold leading-none tabular-nums", tone)}>{ordensQ.data ? value : "—"}</p>
              <p className="truncate text-[11px] text-muted-foreground">{t(`schedule.stat.${key}`)}</p>
            </div>
          </div>
        ))}
      </div>

      <Tabs value={view} onValueChange={(v) => setParams(v === "quadro" ? { view: "quadro" } : {}, { replace: true })}>
        <TabsList>
          <TabsTrigger value="calendario">
            <CalendarDays className="size-4" />
            {t("schedule.tabCalendar")}
          </TabsTrigger>
          <TabsTrigger value="quadro">
            <Columns3 className="size-4" />
            {t("schedule.tabBoard")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="calendario">
          <AgendaPage embedded />
        </TabsContent>
        <TabsContent value="quadro">
          <DistributionPage embedded />
        </TabsContent>
      </Tabs>
    </div>
  );
}
