import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FileText, Download, ArrowRight, Activity, Plus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";
import { listOrdens, listNonConformities, fetchLaudoPdfBlobUrl } from "@/lib/api";
import { PdfLinkButton } from "@/components/PdfLinkButton";
import type { OrdemServicoSummary, NonConformitySummary } from "@inspev/schema";
import { OS_STATUS_VARIANT, fmtOsNumero } from "@/lib/utils";

export function DashboardPage() {
  const { t } = useTranslation();
  const { session, has } = useSession();
  const [ordens, setOrdens] = useState<OrdemServicoSummary[] | null>(null);
  const [naoConformidades, setNaoConformidades] = useState<NonConformitySummary[] | null>(null);

  const fetchData = () => {
    if (has("os.view")) listOrdens().then(setOrdens).catch(() => setOrdens([]));
    if (has("nonconformities.view")) listNonConformities().then(setNaoConformidades).catch(() => setNaoConformidades([]));
  };

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 4000);
    return () => clearInterval(timer);
  }, [has]);

  const abertas = ordens?.filter((o) => o.status === "aberta" || o.status === "atribuida" || o.status === "em_inspecao") ?? [];
  const abertasRnc = naoConformidades?.filter((n) => n.status === "aberta") ?? [];

  return (
    <div className="animate-in space-y-8 fade-in duration-200">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("dashboard.greeting", { name: session?.user.name.split(" ")[0] })}</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-conforme/30 bg-conforme/10 px-2 py-0.5 text-xs font-semibold text-conforme">
              <span className="size-2 rounded-full bg-conforme animate-pulse" />
              {t("dashboard.live")}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{t("dashboard.subtitle")}</p>
        </div>
        {has("os.create") && (
          <Link to="/ordens-servico/nova">
            <Button className="font-semibold shadow-xs">
              <Plus className="size-4" />
              {t("workOrders.newOs")}
            </Button>
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <Card className="border-border/80 bg-card p-4 sm:p-5">
          <CardHeader className="p-0 pb-2">
            <CardDescription className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">{t("dashboard.statOpenOrders")}</CardDescription>
            <CardTitle className="text-2xl font-bold text-foreground sm:text-3xl">{ordens === null ? "—" : abertas.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-border/80 bg-card p-4 sm:p-5">
          <CardHeader className="p-0 pb-2">
            <CardDescription className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">{t("dashboard.statTotalOrders")}</CardDescription>
            <CardTitle className="text-2xl font-bold text-foreground sm:text-3xl">{ordens === null ? "—" : ordens.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card className="border-border/80 bg-card p-4 sm:p-5">
          <CardHeader className="p-0 pb-2">
            <CardDescription className="font-semibold text-xs text-muted-foreground uppercase tracking-wider">{t("dashboard.statOpenNonConformities")}</CardDescription>
            <CardTitle className="text-2xl font-bold text-amber-400 sm:text-3xl">{naoConformidades === null ? "—" : abertasRnc.length}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {has("os.view") && (
        <Card className="border-border/80 bg-card">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 py-4 px-6">
            <CardTitle className="text-base font-bold">{t("dashboard.recentOrders")}</CardTitle>
            <Link to="/ordens-servico" className="text-xs font-semibold text-primary hover:underline flex items-center gap-1">
              {t("dashboard.viewAll")} <ArrowRight className="size-3" />
            </Link>
          </CardHeader>
          <CardContent className="p-4 space-y-2">
            {ordens === null && <p className="text-sm text-muted-foreground p-3">{t("common.loading")}</p>}
            {ordens?.length === 0 && <p className="text-sm text-muted-foreground p-3">{t("workOrders.noneYet")}</p>}
            {ordens?.slice(0, 8).map((o) => {
              const hasReport = o.status === "aprovada" || o.status === "reprovada" || o.status === "emitida";

              return (
                <div
                  key={o.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/70 bg-muted/20 px-4 py-3 text-sm transition-all hover:border-primary/40 hover:bg-muted/40"
                >
                  <Link to={`/ordens-servico/${o.id}`} className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-muted-foreground">{fmtOsNumero(o.numero)}</span>
                      <span className="font-semibold truncate text-foreground">{o.clienteNome}</span>
                      {o.veiculoPlaca && (
                        <span className="font-mono text-xs font-bold bg-muted px-1.5 py-0.5 rounded text-foreground">
                          {o.veiculoPlaca}
                        </span>
                      )}
                    </div>
                  </Link>

                  <div className="flex w-full items-center justify-between gap-2.5 sm:w-auto sm:justify-end">
                    <Badge variant={OS_STATUS_VARIANT[o.status]} className="font-semibold text-xs">
                      {t(`status.${o.status}`)}
                    </Badge>

                    {hasReport && (
                      <div className="flex items-center gap-1">
                        <Link to={`/ordens-servico/${o.id}/laudo`}>
                          <Button size="sm" variant="outline" className="h-7 text-xs gap-1 font-bold text-primary">
                            <FileText className="size-3" />
                            {t("dashboard.reportShort")}
                          </Button>
                        </Link>
                        <PdfLinkButton
                          fetchUrl={() => fetchLaudoPdfBlobUrl(o.id)}
                          title={t("workOrders.downloadPdf")}
                          className="inline-flex size-7 items-center justify-center rounded-md border border-border hover:bg-accent text-primary"
                        >
                          <Download className="size-3" />
                        </PdfLinkButton>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
