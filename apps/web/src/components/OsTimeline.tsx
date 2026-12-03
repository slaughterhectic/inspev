import { useTranslation } from "react-i18next";
import {
  CalendarClock,
  ClipboardCheck,
  FilePlus2,
  FileSignature,
  FileText,
  Flag,
  History,
  ListOrdered,
  Pencil,
  PlayCircle,
  ScanLine,
  ShieldCheck,
  ShieldX,
  UserCheck,
  UserCog,
  UserMinus,
  type LucideIcon,
} from "lucide-react";
import { OS_EVENT_LABELS, type OsEvent, type OsEventAction } from "@inspev/schema";
import { listOsEvents } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useLiveUpdates } from "@/lib/live";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const ICON: Record<OsEventAction, LucideIcon> = {
  criada: FilePlus2,
  editada: Pencil,
  agendada: CalendarClock,
  reagendada: CalendarClock,
  prioridade_alterada: Flag,
  fila_reordenada: ListOrdered,
  atribuida: UserCheck,
  reatribuida: UserCog,
  desatribuida: UserMinus,
  assumida: ScanLine,
  inspecao_iniciada: PlayCircle,
  inspecao_enviada: ClipboardCheck,
  laudo_editado: FileText,
  assinada_rt: FileSignature,
  assinatura_rt_removida: FileSignature,
  certificado_emitido: ShieldCheck,
  certificado_cancelado: ShieldX,
};

const TONE: Partial<Record<OsEventAction, string>> = {
  inspecao_enviada: "bg-conforme/15 text-conforme",
  assinada_rt: "bg-primary/15 text-primary",
  certificado_emitido: "bg-conforme/15 text-conforme",
  certificado_cancelado: "bg-nao-conforme/15 text-nao-conforme",
  assinatura_rt_removida: "bg-nao-conforme/15 text-nao-conforme",
};

function describe(e: OsEvent): string | null {
  const d = e.details as Record<string, string | number | undefined>;
  switch (e.action) {
    case "agendada":
      return d.para ? `${d.para}` : null;
    case "reagendada":
      return d.de ? `${d.de} → ${d.para}` : `${d.para}`;
    case "atribuida":
      return d.para ? `${d.para}` : null;
    case "desatribuida":
      return d.de ? `${d.de}` : null;
    case "reatribuida":
    case "prioridade_alterada":
    case "fila_reordenada":
      return `${d.de ?? "—"} → ${d.para ?? "—"}`;
    case "inspecao_enviada":
      return [d.resultado ? String(d.resultado).toUpperCase() : null, d.itens ? `${d.itens} itens` : null, d.assinatura ? `assinatura: ${d.assinatura}` : null]
        .filter(Boolean)
        .join(" · ");
    case "assinada_rt":
      return [d.assinante, d.forma].filter(Boolean).join(" · ");
    case "certificado_emitido":
    case "certificado_cancelado":
      return d.tipo ? `${String(d.tipo).toUpperCase()} Nº ${d.numero}` : null;
    default:
      return null;
  }
}

/** Audit trail of a service order: who did what, and when (append-only). */
export function OsTimeline({ osId }: { osId: string }) {
  const { t, i18n } = useTranslation();
  const q = useAsync(() => listOsEvents(osId), [osId]);
  useLiveUpdates(q.reload, ["ordens-servico", "responses", "laudos", "certificates"]);
  const events = [...(q.data ?? [])].reverse();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-5 text-muted-foreground" />
          {t("audit.title")}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{t("audit.subtitle")}</p>
      </CardHeader>
      <CardContent>
        {q.loading && !q.data && <div className="h-24 animate-pulse rounded-lg bg-muted/40" />}
        {q.data && q.data.length === 0 && <p className="text-sm text-muted-foreground">{t("audit.empty")}</p>}
        <ol className="relative space-y-4 border-l border-border pl-6">
          {events.map((e) => {
            const Icon = ICON[e.action] ?? History;
            const detail = describe(e);
            return (
              <li key={e.id} className="relative">
                <span
                  className={cn(
                    "absolute -left-[37px] flex size-7 items-center justify-center rounded-full border border-border bg-card",
                    TONE[e.action] ?? "text-muted-foreground",
                  )}
                >
                  <Icon className="size-3.5" />
                </span>
                <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <p className="text-sm font-semibold">{OS_EVENT_LABELS[e.action]}</p>
                  <time className="text-xs tabular-nums text-muted-foreground">
                    {new Date(e.at).toLocaleString(i18n.language, { dateStyle: "short", timeStyle: "short" })}
                  </time>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t(`audit.actor.${e.actorType}`)}: <span className="font-medium text-foreground/80">{e.actorName || "—"}</span>
                  {detail && <> · {detail}</>}
                </p>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
