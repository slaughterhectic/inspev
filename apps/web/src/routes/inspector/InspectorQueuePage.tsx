import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { QrCode, ClipboardList } from "lucide-react";
import { listAssignedOrdens } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLiveUpdates } from "@/lib/live";
import { ScheduleBadge } from "@/components/ScheduleBadge";
import { PriorityBadge } from "@/components/Priority";
import { compareFila } from "@inspev/schema";

export function InspectorQueuePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(listAssignedOrdens, []);
  useLiveUpdates(reload, ["ordens-servico", "responses"]);

  return (
    <div className="animate-in space-y-6 pb-8">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-2xl font-semibold">{t("inspectorQueue.title")}</h1>
        <Button size="sm" variant="outline" onClick={reload}>{t("inspectorQueue.refresh")}</Button>
      </div>

      <Button size="lg" className="w-full justify-center gap-2 text-base" onClick={() => navigate("/escanear")}>
        <QrCode className="size-5" />
        {t("inspectorQueue.scanQr")}
      </Button>

      {loading && (
        <div className="space-y-3">
          {[0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl border border-border/70 bg-muted/40" />)}
        </div>
      )}

      {error && <p className="text-sm text-destructive">{t("inspectorQueue.loadError", { message: error.message })}</p>}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <ClipboardList className="size-8" />
          </div>
          <p className="text-base font-medium">{t("inspectorQueue.noneAssigned")}</p>
          <p className="text-sm text-muted-foreground">{t("inspectorQueue.noneAssignedHint")}</p>
        </Card>
      )}

      <div className="space-y-4">
        {[...(data ?? [])]
          .sort(compareFila)
          .map((os, i) => (
          <button
            key={os.id}
            type="button"
            onClick={() => navigate(`/inspecionar/${os.id}`)}
            className="block w-full text-left"
          >
            <Card className="space-y-2 p-5 transition-all hover:-translate-y-0.5 hover:shadow-lift active:scale-[0.99]">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-3">
                  <span className="inline-flex size-7 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground tabular-nums" title={t("board.position")}>
                    {i + 1}
                  </span>
                  <span className="font-mono text-2xl font-bold tracking-wide">{os.veiculoPlaca ?? os.veiculoChassi ?? "—"}</span>
                </span>
                <span className="rounded-full bg-primary/12 px-3 py-1 text-xs font-semibold text-primary">
                  {t(`serviceType.${os.tipoServico}`)}
                </span>
              </div>
              <p className="text-base text-muted-foreground">{os.clienteNome}</p>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs text-muted-foreground">{t(`status.${os.status}`)}</p>
                <ScheduleBadge when={os.agendadaPara} status={os.status} />
                <PriorityBadge value={os.prioridade} />
              </div>
            </Card>
          </button>
        ))}
      </div>
    </div>
  );
}
