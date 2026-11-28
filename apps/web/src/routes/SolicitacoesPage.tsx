import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { CalendarClock, ChevronRight, FileText, Globe, ScanText, Settings2 } from "lucide-react";
import { SERVICE_TYPE_LABELS, type AgendaConfig, type Solicitacao, type SolicitacaoStatus } from "@inspev/schema";
import { getAgendaConfig, listSolicitacoes, saveAgendaConfig } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useLiveUpdates } from "@/lib/live";
import { useSession } from "@/lib/session";
import { useToast } from "@/components/ui/toast";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn, fmtOsNumero } from "@/lib/utils";

/** Booked times are Betim-local regardless of the viewer's own timezone. */
export const fmtSlot = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);

export const STATUS_VARIANT: Record<SolicitacaoStatus, "warning" | "success" | "muted"> = {
  nova: "warning",
  convertida: "success",
  recusada: "muted",
};

type Filter = SolicitacaoStatus | "todas";

/**
 * "Pedidos do site": booking requests drivers sent from the public website,
 * with their documents and the data read from them. Reception reviews each one
 * and converts it into a service order.
 */
export function SolicitacoesPage() {
  const { t } = useTranslation();
  const { has } = useSession();
  const q = useAsync(listSolicitacoes, []);
  useLiveUpdates(q.reload, ["solicitacoes"]);
  const [filter, setFilter] = useState<Filter>("nova");
  const [showConfig, setShowConfig] = useState(false);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { nova: 0, convertida: 0, recusada: 0, todas: 0 };
    for (const s of q.data ?? []) (c[s.status]++, c.todas++);
    return c;
  }, [q.data]);
  const rows = (q.data ?? []).filter((s) => filter === "todas" || s.status === filter);

  return (
    <div className="animate-in space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("solicitacoes.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{t("solicitacoes.subtitle")}</p>
        </div>
        {has("os.assign") && (
          <Button variant="outline" onClick={() => setShowConfig((v) => !v)}>
            <Settings2 />
            {t("solicitacoes.hours.button")}
          </Button>
        )}
      </div>

      {showConfig && <AgendaConfigCard onClose={() => setShowConfig(false)} />}

      <div className="flex flex-wrap gap-2">
        {(["nova", "convertida", "recusada", "todas"] as Filter[]).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors",
              filter === f ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`solicitacoes.filter.${f}`)} <span className="ml-1 tabular-nums opacity-70">{counts[f]}</span>
          </button>
        ))}
      </div>

      {q.loading && !q.data && <div className="h-32 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {q.error && <p className="text-sm text-destructive">{t("common.loadError", { message: q.error.message })}</p>}

      {q.data && rows.length === 0 && (
        <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <Globe className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t("solicitacoes.empty")}</p>
        </Card>
      )}

      <div className="space-y-2">
        {rows.map((s) => (
          <SolicitacaoRow key={s.id} s={s} />
        ))}
      </div>
    </div>
  );
}

function SolicitacaoRow({ s }: { s: Solicitacao }) {
  const { t } = useTranslation();
  const ocrCount = Object.values(s.origem).filter((v) => v === "ocr").length;
  return (
    <Link to={`/pedidos-site/${s.id}`} className="block">
      <Card className="flex items-center gap-4 p-4 transition-colors hover:bg-accent/50">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">#{s.numero}</span>
            <span className="truncate font-semibold">{s.clienteNome}</span>
            <Badge variant={STATUS_VARIANT[s.status]}>{t(`solicitacoes.status.${s.status}`)}</Badge>
            {s.ordemServicoNumero != null && <Badge variant="outline">OS {fmtOsNumero(s.ordemServicoNumero)}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <CalendarClock className="size-4" />
              {fmtSlot(s.agendadaPara)}
            </span>
            <span className="font-mono">{s.veiculoPlaca ?? s.veiculoChassi ?? "—"}</span>
            <span>{SERVICE_TYPE_LABELS[s.tipoServico]}</span>
            <span className="inline-flex items-center gap-1">
              <FileText className="size-3.5" />
              {t("solicitacoes.docsCount", { count: s.documentos.length })}
            </span>
            {ocrCount > 0 && (
              <span className="inline-flex items-center gap-1">
                <ScanText className="size-3.5" />
                {t("solicitacoes.ocrCount", { count: ocrCount })}
              </span>
            )}
          </div>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
      </Card>
    </Link>
  );
}

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;

/** Opening hours, slot size and capacity used to offer times on the website. */
function AgendaConfigCard({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const q = useAsync(getAgendaConfig, []);
  const [draft, setDraft] = useState<AgendaConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [closedText, setClosedText] = useState<string | null>(null);
  const cfg = draft ?? q.data;
  if (!cfg) return <div className="h-40 animate-pulse rounded-xl border border-border/70 bg-muted/40" />;

  const set = (patch: Partial<AgendaConfig>) => setDraft({ ...cfg, ...patch });
  const setDay = (i: number, v: AgendaConfig["horarios"][number]) => set({ horarios: cfg.horarios.map((h, k) => (k === i ? v : h)) });
  const num = (v: string) => Math.max(0, Number(v) || 0);

  async function save() {
    if (!cfg) return;
    const fechados =
      closedText == null ? cfg.fechados : closedText.split(/[,\s]+/).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x));
    setSaving(true);
    try {
      await saveAgendaConfig({ ...cfg, fechados });
      toast(t("solicitacoes.hours.saved"), "success");
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="space-y-5 p-5">
      <div>
        <h2 className="font-semibold">{t("solicitacoes.hours.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("solicitacoes.hours.hint")}</p>
      </div>
      <div className="grid gap-2">
        {WEEKDAYS.map((d, i) => {
          const h = cfg.horarios[i] ?? null;
          return (
            <div key={d} className="flex flex-wrap items-center gap-3">
              <label className="flex w-28 items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={!!h}
                  onChange={(e) => setDay(i, e.target.checked ? { abre: "08:00", fecha: "17:00" } : null)}
                />
                {t(`solicitacoes.hours.days.${d}`)}
              </label>
              {h ? (
                <>
                  <Input type="time" value={h.abre} onChange={(e) => setDay(i, { ...h, abre: e.target.value })} className="w-32" />
                  <span className="text-sm text-muted-foreground">{t("solicitacoes.hours.to")}</span>
                  <Input type="time" value={h.fecha} onChange={(e) => setDay(i, { ...h, fecha: e.target.value })} className="w-32" />
                </>
              ) : (
                <span className="text-sm text-muted-foreground">{t("solicitacoes.hours.closed")}</span>
              )}
            </div>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-4">
        {(
          [
            ["slotMinutos", "slot"],
            ["capacidade", "capacity"],
            ["antecedenciaHoras", "notice"],
            ["horizonteDias", "horizon"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t(`solicitacoes.hours.${label}`)}</label>
            <Input type="number" min={0} value={cfg[key]} onChange={(e) => set({ [key]: num(e.target.value) })} />
          </div>
        ))}
      </div>
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-muted-foreground">{t("solicitacoes.hours.closedDates")}</label>
        <Input
          placeholder="2026-12-25, 2027-01-01"
          value={closedText ?? cfg.fechados.join(", ")}
          onChange={(e) => setClosedText(e.target.value)}
        />
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
        <Button onClick={save} disabled={saving} className="font-semibold">{t("common.save")}</Button>
      </div>
    </Card>
  );
}
