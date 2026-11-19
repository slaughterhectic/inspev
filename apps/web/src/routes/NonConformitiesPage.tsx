import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { type NonConformityStatus, type NonConformitySummary } from "@inspev/schema";
import { listNonConformities, updateNonConformity } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { fmtOsNumero } from "@/lib/utils";

const STATUS_LABEL: Record<NonConformityStatus, string> = {
  aberta: "Aberta",
  corrigida: "Corrigida",
  reinspecao_agendada: "Reinspeção agendada",
};
const STATUS_VARIANT: Record<NonConformityStatus, "danger" | "success" | "warning"> = {
  aberta: "danger",
  corrigida: "success",
  reinspecao_agendada: "warning",
};

export function NonConformitiesPage() {
  const { has } = useSession();
  const { data, loading, error, reload } = useAsync(listNonConformities, []);
  const [filter, setFilter] = useState<NonConformityStatus | "">("");
  const [resolving, setResolving] = useState<NonConformitySummary | null>(null);

  if (!has("nonconformities.view")) return <p className="text-sm text-muted-foreground">Sem permissão para ver não conformidades.</p>;

  const filtered = (data ?? []).filter((n) => !filter || n.status === filter);

  return (
    <div className="animate-in space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Não conformidades</h1>
          <p className="mt-1 text-sm text-muted-foreground">Itens reprovados tratados como registros próprios, com evidência e disposição.</p>
        </div>
        <Select value={filter} onChange={(e) => setFilter(e.target.value as NonConformityStatus | "")} className="w-56">
          <option value="">Todas as situações</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
      </div>

      {loading && <div className="h-40 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {error && <p className="text-sm text-destructive">Falha ao carregar: {error.message}</p>}

      {filtered.length === 0 && !loading && (
        <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <AlertTriangle className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Nenhuma não conformidade encontrada.</p>
        </Card>
      )}

      <div className="space-y-2">
        {filtered.map((n) => (
          <Card key={n.id} className="space-y-2 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{n.descricao}</p>
                <p className="text-xs text-muted-foreground">
                  <Link to={`/ordens-servico/${n.ordemServicoId}`} className="hover:underline">{fmtOsNumero(n.ordemServicoNumero)}</Link>
                  {" · "}{n.veiculoPlaca ?? n.veiculoChassi ?? "—"}
                </p>
              </div>
              <Badge variant={STATUS_VARIANT[n.status]}>{STATUS_LABEL[n.status]}</Badge>
            </div>
            {n.disposicao && <p className="text-sm text-muted-foreground">Disposição: {n.disposicao}</p>}
            {has("nonconformities.resolve") && n.status !== "corrigida" && (
              <Button variant="outline" size="sm" onClick={() => setResolving(n)}>Resolver</Button>
            )}
          </Card>
        ))}
      </div>

      {resolving && (
        <ResolveDialog
          item={resolving}
          onClose={() => setResolving(null)}
          onSaved={() => {
            setResolving(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function ResolveDialog({ item, onClose, onSaved }: { item: NonConformitySummary; onClose: () => void; onSaved: () => void }) {
  const [disposicao, setDisposicao] = useState(item.disposicao ?? "");
  const [status, setStatus] = useState<NonConformityStatus>(item.status === "aberta" ? "corrigida" : item.status);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await updateNonConformity(item.id, { disposicao: disposicao.trim() || null, status });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <Card className="w-full max-w-md space-y-4 p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">Resolver não conformidade</h2>
        <p className="text-sm text-muted-foreground">{item.descricao}</p>
        <Textarea value={disposicao} onChange={(e) => setDisposicao(e.target.value)} placeholder="Disposição / ação tomada" rows={3} />
        <Select value={status} onChange={(e) => setStatus(e.target.value as NonConformityStatus)}>
          {Object.entries(STATUS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </Select>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Salvando…" : "Salvar"}</Button>
        </div>
      </Card>
    </div>
  );
}
