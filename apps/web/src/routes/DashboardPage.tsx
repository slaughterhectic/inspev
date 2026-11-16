import { Link, useNavigate } from "react-router-dom";
import { useAsync } from "@/hooks/useAsync";
import { vehicleLabel } from "@inspec/schema";
import { listChecklists, listResponses } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const fmtDate = (d: Date) =>
  d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
const fmtShort = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const nf = (n: number) => n.toLocaleString("pt-BR");
const pct = (n: number, total: number) => (total === 0 ? 0 : Math.round((n / total) * 100));

const WEEKS = 8;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export function DashboardPage() {
  const responsesQ = useAsync(() => listResponses(500), []);
  const templatesQ = useAsync(() => listChecklists(), []);
  const navigate = useNavigate();

  if (responsesQ.loading || templatesQ.loading) return <DashboardSkeleton />;
  if (responsesQ.error || templatesQ.error) {
    return (
      <p className="text-sm text-nao-conforme">
        Erro ao carregar o painel: {(responsesQ.error ?? templatesQ.error)?.message}
      </p>
    );
  }

  const responses = responsesQ.data ?? [];
  const templates = templatesQ.data ?? [];
  const templateName = new Map(templates.map((t) => [t.id, t.name]));

  const total = responses.length;
  const approved = responses.filter((r) => r.nonConformingCount === 0).length;
  const totalNonConf = responses.reduce((s, r) => s + r.nonConformingCount, 0);
  const totalAtencao = responses.reduce((s, r) => s + r.atencaoCount, 0);
  const totalNA = responses.reduce((s, r) => s + r.naCount, 0);
  const totalAnswers = responses.reduce((s, r) => s + r.answerCount, 0);
  const totalConforme = totalAnswers - totalAtencao - totalNonConf - totalNA;
  const activeTemplates = templates.filter((t) => t.isActive).length;

  const distribution = [
    { label: "Aprovado", value: totalConforme, varName: "--conforme" },
    { label: "Atenção", value: totalAtencao, varName: "--atencao" },
    { label: "Reprovado", value: totalNonConf, varName: "--nao-conforme" },
    { label: "Não se aplica", value: totalNA, varName: "--nao-se-aplica" },
  ];

  const byInspector = Object.values(
    responses.reduce<Record<string, { name: string; count: number; approved: number }>>((acc, r) => {
      const name = r.inspectorName ?? "Sem inspetor";
      const g = (acc[name] ??= { name, count: 0, approved: 0 });
      g.count += 1;
      if (r.nonConformingCount === 0) g.approved += 1;
      return acc;
    }, {}),
  ).sort((a, b) => b.count - a.count);
  const inspectorMax = byInspector[0]?.count ?? 1;

  const now = Date.now();
  const buckets = Array.from({ length: WEEKS }, (_, i) => ({
    start: new Date(now - (i + 1) * WEEK_MS),
    approved: 0,
    reproved: 0,
  }));
  for (const r of responses) {
    const bucket = buckets[Math.floor((now - r.startedAt.getTime()) / WEEK_MS)];
    if (!bucket) continue;
    if (r.nonConformingCount === 0) bucket.approved += 1;
    else bucket.reproved += 1;
  }
  const weeks = buckets.reverse();
  const weekMax = Math.max(1, ...weeks.map((w) => w.approved + w.reproved));

  const recent = [...responses]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, 8);

  if (total === 0) {
    return (
      <div className="space-y-6">
        <Header />
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <p className="text-muted-foreground">Nenhuma inspeção registrada ainda.</p>
            <Link to="/checklists" className="text-sm font-medium underline underline-offset-4">
              Gerenciar checklists
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Header />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Inspeções" value={nf(total)} sub="total registrado" />
        <Stat
          label="Taxa de aprovação"
          value={`${pct(approved, total)}%`}
          sub={`${nf(approved)} de ${nf(total)} aprovadas`}
          accent="conforme"
        />
        <Stat
          label="Reprovações"
          value={nf(totalNonConf)}
          sub="itens reprovados"
          accent="nao-conforme"
        />
        <Stat label="Checklists ativos" value={nf(activeTemplates)} sub={`de ${nf(templates.length)} modelos`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Aprovação geral</CardTitle>
          </CardHeader>
          <CardContent>
            <Donut segments={distribution} />
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Inspeções por semana</CardTitle>
          </CardHeader>
          <CardContent>
            <WeeklyBars weeks={weeks} max={weekMax} />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Respostas por inspetor</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {byInspector.map((it) => {
            const rate = pct(it.approved, it.count);
            return (
              <div key={it.name} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate font-medium">{it.name}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {nf(it.count)} resp. · {rate}% aprov.
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${pct(it.count, inspectorMax)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Inspeções recentes</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="pb-2 font-medium">Placa</th>
                  <th className="pb-2 font-medium">Checklist</th>
                  <th className="pb-2 font-medium">Inspetor</th>
                  <th className="pb-2 font-medium">Data</th>
                  <th className="pb-2 text-center font-medium">Reprov.</th>
                  <th className="pb-2 text-right font-medium">Resultado</th>
                  <th className="w-4" aria-hidden />
                </tr>
              </thead>
              <tbody>
                {recent.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => navigate(`/responses/${r.id}`)}
                    className="cursor-pointer border-t border-border/60 transition-colors hover:bg-muted/50"
                  >
                    <td className="py-2.5 font-mono font-medium">{vehicleLabel(r)}</td>
                    <td className="max-w-[18rem] truncate py-2.5 text-muted-foreground">
                      {templateName.get(r.templateId) ?? "—"}
                    </td>
                    <td className="max-w-[12rem] truncate py-2.5 text-muted-foreground">
                      {r.inspectorName ?? "—"}
                    </td>
                    <td className="py-2.5 text-muted-foreground">{fmtDate(r.startedAt)}</td>
                    <td className="py-2.5 text-center tabular-nums">{r.nonConformingCount}</td>
                    <td className="py-2.5 text-right">
                      {r.nonConformingCount === 0 ? (
                        <Badge variant="success">Aprovado</Badge>
                      ) : (
                        <Badge variant="danger">Reprovado</Badge>
                      )}
                    </td>
                    <td className="py-2.5 pl-2 text-right text-muted-foreground">›</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Header() {
  return (
    <div>
      <h1 className="text-2xl font-bold tracking-tight">Painel</h1>
      <p className="text-sm text-muted-foreground">Visão geral das inspeções realizadas</p>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent?: "conforme" | "nao-conforme";
}) {
  const valueCls =
    accent === "conforme" ? "text-conforme" : accent === "nao-conforme" ? "text-nao-conforme" : "";
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className={`mt-1 text-3xl font-bold ${valueCls}`}>{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
      </CardContent>
    </Card>
  );
}

function Donut({ segments }: { segments: { label: string; value: number; varName: string }[] }) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  let acc = 0;
  const stops = segments
    .map((s) => {
      const start = (acc / total) * 100;
      acc += s.value;
      return `var(${s.varName}) ${start}% ${(acc / total) * 100}%`;
    })
    .join(", ");
  return (
    <div className="flex items-center gap-6">
      <div className="relative h-36 w-36 shrink-0">
        <div className="h-full w-full rounded-full" style={{ background: `conic-gradient(${stops})` }} />
        <div className="absolute inset-[14px] flex flex-col items-center justify-center rounded-full bg-card">
          <span className="text-2xl font-bold">{pct(segments[0]?.value ?? 0, total)}%</span>
          <span className="text-xs text-muted-foreground">aprovadas</span>
        </div>
      </div>
      <ul className="space-y-2">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2 text-sm">
            <span className="h-3 w-3 rounded-sm" style={{ background: `var(${s.varName})` }} />
            <span className="font-medium">{s.label}</span>
            <span className="text-muted-foreground">
              {nf(s.value)} · {pct(s.value, total)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WeeklyBars({
  weeks,
  max,
}: {
  weeks: { start: Date; approved: number; reproved: number }[];
  max: number;
}) {
  return (
    <div>
      <div className="flex h-44 items-stretch gap-2">
        {weeks.map((w, i) => {
          const t = w.approved + w.reproved;
          const heightPct = t === 0 ? 0 : Math.max(6, (t / max) * 100);
          return (
            <div key={i} className="flex h-full flex-1 flex-col items-center gap-1">
              <span className="text-[10px] tabular-nums text-muted-foreground">{t || ""}</span>
              <div className="flex w-full flex-1 items-end">
                <div
                  className="flex w-full flex-col-reverse overflow-hidden rounded-t-sm"
                  style={{ height: `${heightPct}%` }}
                >
                  <div className="bg-conforme" style={{ flexGrow: w.approved }} />
                  <div className="bg-nao-conforme" style={{ flexGrow: w.reproved }} />
                </div>
              </div>
              <span className="text-[10px] text-muted-foreground">{fmtShort(w.start)}</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-conforme" /> Aprovadas
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-nao-conforme" /> Reprovadas
        </span>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Header />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="h-56 animate-pulse rounded-xl bg-muted lg:col-span-2" />
        <div className="h-56 animate-pulse rounded-xl bg-muted lg:col-span-3" />
      </div>
      <div className="h-48 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
