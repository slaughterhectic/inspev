import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Download,
  FileText,
  Inbox,
  Plus,
} from "lucide-react";
import {
  SERVICE_TYPE_LABELS,
  type ChecklistResponseSummary,
  type NonConformitySummary,
  type OrdemServicoStatus,
  type OrdemServicoSummary,
} from "@inspev/schema";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/session";
import { listOrdens, listNonConformities, listResponses, fetchLaudoPdfBlobUrl } from "@/lib/api";
import { useLiveUpdates } from "@/lib/live";
import { PdfLinkButton } from "@/components/PdfLinkButton";
import { ScheduleBadge } from "@/components/ScheduleBadge";
import { OS_STATUS_VARIANT, cn, fmtOsNumero } from "@/lib/utils";

// Hex mirrors of the CSS status tokens — SVG presentation attributes can't read CSS vars reliably.
const C = {
  primary: "#5e6ad2",
  conforme: "#38a06f",
  atencao: "#e3931c",
  naoConforme: "#d14b3f",
  muted: "#6b7280",
  grid: "rgba(255,255,255,0.06)",
  axis: "#9ca3af",
};

const STATUS_COLOR: Record<OrdemServicoStatus, string> = {
  rascunho: "#4b5563",
  aberta: "#94a3b8",
  atribuida: C.primary,
  em_inspecao: C.atencao,
  aprovada: C.conforme,
  reprovada: C.naoConforme,
  emitida: "#2dd4bf",
  entregue: "#64748b",
  cancelada: "#374151",
};

const IN_PROGRESS: OrdemServicoStatus[] = ["atribuida", "em_inspecao"];
const DAYS = 14;

function dayKey(d: Date): string {
  return d.toLocaleDateString("sv-SE"); // YYYY-MM-DD in local time
}

export function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { session, has } = useSession();
  const [ordens, setOrdens] = useState<OrdemServicoSummary[] | null>(null);
  const [responses, setResponses] = useState<ChecklistResponseSummary[] | null>(null);
  const [ncs, setNcs] = useState<NonConformitySummary[] | null>(null);

  const fetchData = useCallback(() => {
    if (has("os.view")) listOrdens().then(setOrdens).catch(() => setOrdens([]));
    if (has("responses.view")) listResponses({ limit: 500 }).then(setResponses).catch(() => setResponses([]));
    if (has("nonconformities.view")) listNonConformities().then(setNcs).catch(() => setNcs([]));
  }, [has]);

  useEffect(fetchData, [fetchData]);
  const live = useLiveUpdates(fetchData);

  const stats = useMemo(() => {
    const os = ordens ?? [];
    const aprovadas = os.filter((o) => o.status === "aprovada" || o.status === "emitida" || o.status === "entregue").length;
    const reprovadas = os.filter((o) => o.status === "reprovada").length;
    return {
      inProgress: os.filter((o) => IN_PROGRESS.includes(o.status)).length,
      waiting: os.filter((o) => o.status === "aberta").length,
      approvalRate: aprovadas + reprovadas > 0 ? Math.round((aprovadas / (aprovadas + reprovadas)) * 100) : null,
      decided: aprovadas + reprovadas,
      openNcs: (ncs ?? []).filter((n) => n.status === "aberta").length,
    };
  }, [ordens, ncs]);

  const trend = useMemo(() => {
    const today = new Date();
    const days = Array.from({ length: DAYS }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (DAYS - 1 - i));
      return d;
    });
    const buckets = new Map(days.map((d) => [dayKey(d), { aprovadas: 0, comReprovacao: 0 }]));
    for (const r of responses ?? []) {
      if (!r.completedAt) continue;
      const b = buckets.get(dayKey(new Date(r.completedAt)));
      if (!b) continue;
      if (r.nonConformingCount > 0) b.comReprovacao += 1;
      else b.aprovadas += 1;
    }
    const fmt = new Intl.DateTimeFormat(i18n.language, { day: "2-digit", month: "2-digit" });
    return days.map((d) => ({ day: fmt.format(d), ...buckets.get(dayKey(d))! }));
  }, [responses, i18n.language]);

  const byStatus = useMemo(() => {
    const counts = new Map<OrdemServicoStatus, number>();
    for (const o of ordens ?? []) counts.set(o.status, (counts.get(o.status) ?? 0) + 1);
    return [...counts.entries()]
      .map(([status, value]) => ({ status, name: t(`status.${status}`), value }))
      .sort((a, b) => b.value - a.value);
  }, [ordens, t]);

  const byService = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of ordens ?? []) counts.set(o.tipoServico, (counts.get(o.tipoServico) ?? 0) + 1);
    return [...counts.entries()]
      .map(([k, value]) => ({ name: SERVICE_TYPE_LABELS[k as keyof typeof SERVICE_TYPE_LABELS].split(" — ")[0], value }))
      .sort((a, b) => b.value - a.value);
  }, [ordens]);

  const inspectionsInRange = trend.reduce((n, d) => n + d.aprovadas + d.comReprovacao, 0);

  return (
    <div className="animate-in space-y-6 fade-in duration-200">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {t("dashboard.greeting", { name: session?.user.name.split(" ")[0] })}
            </h1>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold",
                live ? "border-conforme/30 bg-conforme/10 text-conforme" : "border-border text-muted-foreground",
              )}
            >
              <span className={cn("size-2 rounded-full", live ? "animate-pulse bg-conforme" : "bg-muted-foreground")} />
              {live ? t("dashboard.live") : t("dashboard.connecting")}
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

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <Kpi icon={Activity} tone="primary" label={t("dashboard.statOpenOrders")} value={ordens ? stats.inProgress : null} hint={t("dashboard.hintInProgress")} to="/ordens-servico" />
        <Kpi icon={Inbox} tone="muted" label={t("dashboard.statWaiting")} value={ordens ? stats.waiting : null} hint={t("dashboard.hintWaiting")} to="/ordens-servico" />
        <Kpi
          icon={CheckCircle2}
          tone="conforme"
          label={t("dashboard.statApprovalRate")}
          value={ordens ? (stats.approvalRate == null ? "—" : `${stats.approvalRate}%`) : null}
          hint={t("dashboard.hintApprovalRate", { count: stats.decided })}
        />
        <Kpi icon={AlertTriangle} tone="atencao" label={t("dashboard.statOpenNonConformities")} value={ncs ? stats.openNcs : null} hint={t("dashboard.hintNcs")} to="/nao-conformidades" />
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold">{t("dashboard.trendTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("dashboard.trendSubtitle", { count: inspectionsInRange, days: DAYS })}</p>
            </div>
            <div className="flex gap-3 text-xs text-muted-foreground">
              <Legend color={C.conforme} label={t("dashboard.seriesApproved")} />
              <Legend color={C.naoConforme} label={t("dashboard.seriesWithFailures")} />
            </div>
          </div>
          <div className="h-56">
            {responses === null ? (
              <ChartSkeleton />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gA" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={C.conforme} stopOpacity={0.35} />
                      <stop offset="100%" stopColor={C.conforme} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gR" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={C.naoConforme} stopOpacity={0.35} />
                      <stop offset="100%" stopColor={C.naoConforme} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={C.grid} vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: C.axis, fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                  <YAxis allowDecimals={false} tick={{ fill: C.axis, fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip />} cursor={{ stroke: "rgba(255,255,255,0.15)" }} />
                  <Area type="monotone" dataKey="aprovadas" name={t("dashboard.seriesApproved")} stackId="1" stroke={C.conforme} fill="url(#gA)" strokeWidth={2} />
                  <Area type="monotone" dataKey="comReprovacao" name={t("dashboard.seriesWithFailures")} stackId="1" stroke={C.naoConforme} fill="url(#gR)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <p className="font-semibold">{t("dashboard.statusTitle")}</p>
          <p className="text-xs text-muted-foreground">{t("dashboard.statusSubtitle", { count: ordens?.length ?? 0 })}</p>
          {ordens === null ? (
            <div className="mt-4 h-48"><ChartSkeleton /></div>
          ) : byStatus.length === 0 ? (
            <EmptyChart label={t("workOrders.noneYet")} />
          ) : (
            <>
              <div className="relative mx-auto mt-2 h-40 w-40">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={byStatus} dataKey="value" nameKey="name" innerRadius={48} outerRadius={70} paddingAngle={2} stroke="none">
                      {byStatus.map((s) => (
                        <Cell key={s.status} fill={STATUS_COLOR[s.status]} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-2xl font-bold tabular-nums">{ordens.length}</span>
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground">OS</span>
                </div>
              </div>
              <ul className="mt-3 space-y-1.5">
                {byStatus.slice(0, 6).map((s) => (
                  <li key={s.status} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-muted-foreground">
                      <span className="size-2.5 rounded-sm" style={{ background: STATUS_COLOR[s.status] }} />
                      {s.name}
                    </span>
                    <span className="font-semibold tabular-nums">{s.value}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {has("os.view") && (
          <Card className="overflow-hidden p-0 lg:col-span-2">
            <div className="flex items-center justify-between border-b border-border/60 px-5 py-4">
              <p className="font-semibold">{t("dashboard.recentOrders")}</p>
              <Link to="/ordens-servico" className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                {t("dashboard.viewAll")} <ArrowRight className="size-3" />
              </Link>
            </div>
            <div className="divide-y divide-border/60">
              {ordens === null && <p className="p-5 text-sm text-muted-foreground">{t("common.loading")}</p>}
              {ordens?.length === 0 && (
                <div className="flex flex-col items-center gap-2 p-8 text-center text-sm text-muted-foreground">
                  <ClipboardList className="size-6" />
                  {t("workOrders.noneYet")}
                </div>
              )}
              {ordens?.slice(0, 7).map((o) => {
                const hasReport = o.status === "aprovada" || o.status === "reprovada" || o.status === "emitida";
                return (
                  <div key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-muted/30">
                    <span className="size-2 shrink-0 rounded-full" style={{ background: STATUS_COLOR[o.status] }} />
                    <Link to={`/ordens-servico/${o.id}`} className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-muted-foreground">{fmtOsNumero(o.numero)}</span>
                        <span className="truncate font-semibold">{o.clienteNome}</span>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {[o.veiculoPlaca ?? o.veiculoChassi, o.checklistNome, o.inspetorNome].filter(Boolean).join(" · ")}
                      </p>
                    </Link>
                    <ScheduleBadge when={o.agendadaPara} status={o.status} />
                    <Badge variant={OS_STATUS_VARIANT[o.status]} className="text-xs font-semibold">
                      {t(`status.${o.status}`)}
                    </Badge>
                    {hasReport && (
                      <div className="flex items-center gap-1">
                        <Link to={`/ordens-servico/${o.id}/laudo`}>
                          <Button size="sm" variant="outline" className="h-7 gap-1 text-xs font-bold text-primary">
                            <FileText className="size-3" />
                            {t("dashboard.reportShort")}
                          </Button>
                        </Link>
                        <PdfLinkButton
                          fetchUrl={() => fetchLaudoPdfBlobUrl(o.id)}
                          title={t("workOrders.downloadPdf")}
                          className="inline-flex size-7 items-center justify-center rounded-md border border-border text-primary hover:bg-accent"
                        >
                          <Download className="size-3" />
                        </PdfLinkButton>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        <Card className="p-5">
          <p className="font-semibold">{t("dashboard.serviceTitle")}</p>
          <p className="text-xs text-muted-foreground">{t("dashboard.serviceSubtitle")}</p>
          {ordens === null ? (
            <div className="mt-4 h-48"><ChartSkeleton /></div>
          ) : byService.length === 0 ? (
            <EmptyChart label={t("workOrders.noneYet")} />
          ) : (
            <div className="mt-3" style={{ height: Math.max(140, byService.length * 34) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={byService} layout="vertical" margin={{ top: 0, right: 12, left: 0, bottom: 0 }}>
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={84} tick={{ fill: C.axis, fontSize: 11 }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(255,255,255,0.04)" }} />
                  <Bar dataKey="value" name="OS" fill={C.primary} radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

const TONE: Record<string, string> = {
  primary: "bg-primary/12 text-primary",
  muted: "bg-muted text-muted-foreground",
  conforme: "bg-conforme/12 text-conforme",
  atencao: "bg-atencao/12 text-atencao",
};

function Kpi({
  icon: Icon,
  tone,
  label,
  value,
  hint,
  to,
}: {
  icon: typeof Activity;
  tone: keyof typeof TONE;
  label: string;
  value: number | string | null;
  hint: string;
  to?: string;
}) {
  const body = (
    <Card className={cn("h-full p-4 sm:p-5", to && "transition-colors hover:border-primary/40")}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
        <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg", TONE[tone])}>
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums sm:text-3xl">{value ?? "—"}</p>
      <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="size-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  );
}

function ChartSkeleton() {
  return <div className="h-full w-full animate-pulse rounded-lg bg-muted/40" />;
}

function EmptyChart({ label }: { label: string }) {
  return <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">{label}</div>;
}

type TooltipPayload = { name?: string; value?: number; color?: string; payload?: { fill?: string } };
function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: TooltipPayload[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lift">
      {label && <p className="mb-1 font-semibold">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2">
          <span className="size-2 rounded-sm" style={{ background: p.color ?? p.payload?.fill }} />
          <span className="text-muted-foreground">{p.name}</span>
          <span className="ml-auto font-semibold tabular-nums">{p.value}</span>
        </p>
      ))}
    </div>
  );
}
