import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useSession } from "@/lib/session";
import { listOrdens, listNonConformities } from "@/lib/api";
import type { OrdemServicoSummary, NonConformitySummary } from "@inspev/schema";
import { OS_STATUS_VARIANT, fmtOsNumero } from "@/lib/utils";
import { OS_STATUS_LABELS } from "@inspev/schema";

export function DashboardPage() {
  const { session, has } = useSession();
  const [ordens, setOrdens] = useState<OrdemServicoSummary[] | null>(null);
  const [naoConformidades, setNaoConformidades] = useState<NonConformitySummary[] | null>(null);

  useEffect(() => {
    if (has("os.view")) listOrdens().then(setOrdens).catch(() => setOrdens([]));
    if (has("nonconformities.view")) listNonConformities().then(setNaoConformidades).catch(() => setNaoConformidades([]));
  }, [has]);

  const abertas = ordens?.filter((o) => o.status === "aberta" || o.status === "atribuida" || o.status === "em_inspecao") ?? [];
  const abertasRnc = naoConformidades?.filter((n) => n.status === "aberta") ?? [];

  return (
    <div className="animate-in space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold">Olá, {session?.user.name.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Painel da INSPEV — visão geral das inspeções.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Ordens em andamento</CardDescription>
            <CardTitle className="font-display text-3xl">{ordens === null ? "—" : abertas.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total de OS</CardDescription>
            <CardTitle className="font-display text-3xl">{ordens === null ? "—" : ordens.length}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Não conformidades abertas</CardDescription>
            <CardTitle className="font-display text-3xl">{naoConformidades === null ? "—" : abertasRnc.length}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {has("os.view") && (
        <Card>
          <CardHeader>
            <CardTitle>Ordens de serviço recentes</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {ordens === null && <p className="text-sm text-muted-foreground">Carregando…</p>}
            {ordens?.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma ordem de serviço ainda.</p>}
            {ordens?.slice(0, 8).map((o) => (
              <Link
                key={o.id}
                to={`/ordens-servico/${o.id}`}
                className="flex items-center justify-between rounded-lg border border-border/60 px-4 py-3 text-sm transition-colors hover:bg-accent"
              >
                <span className="font-medium">{fmtOsNumero(o.numero)} · {o.veiculoPlaca ?? o.veiculoChassi ?? "—"}</span>
                <span className="flex items-center gap-3 text-muted-foreground">
                  {o.clienteNome}
                  <Badge variant={OS_STATUS_VARIANT[o.status]}>{OS_STATUS_LABELS[o.status]}</Badge>
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
