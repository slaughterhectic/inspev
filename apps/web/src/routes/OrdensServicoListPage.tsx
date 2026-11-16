import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Pencil, Trash2, ClipboardList, UserPlus } from "lucide-react";
import {
  OS_STATUS_LABELS,
  SERVICE_TYPE_LABELS,
  type OrdemServicoStatus,
  type OrdemServicoSummary,
} from "@inspec/schema";
import { listOrdens, deleteOrdem, listInspectors, listChecklists, assignOrdem } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { fmtOsNumero, OS_STATUS_VARIANT } from "@/lib/utils";

/** OS states from which a coordenador can (re)assign an inspector. */
const ASSIGNABLE_STATUSES = new Set<OrdemServicoStatus>(["aberta", "atribuida"]);

export function OrdensServicoListPage() {
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(listOrdens, []);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [assigning, setAssigning] = useState<OrdemServicoSummary | null>(null);

  async function handleDelete(id: string, numero: number) {
    if (!confirm(`Excluir a ${fmtOsNumero(numero)}? Esta ação não pode ser desfeita.`)) return;
    setDeletingId(id);
    try {
      await deleteOrdem(id);
      reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Falha ao excluir.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight">Ordens de serviço</h1>
          <p className="text-sm text-muted-foreground">
            Abertura, atribuição e acompanhamento das inspeções.
          </p>
        </div>
        <Button onClick={() => navigate("/ordens-servico/nova")}>
          <Plus />
          Nova OS
        </Button>
      </div>

      {loading && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[76px] animate-pulse rounded-xl border border-border/70 bg-muted/40" />
          ))}
        </div>
      )}

      {error && (
        <Card className="p-6 text-sm text-destructive">
          Não foi possível carregar as ordens de serviço: {error.message}{" "}
          <button className="font-medium underline underline-offset-4" onClick={reload}>
            Tentar novamente
          </button>
        </Card>
      )}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <ClipboardList className="size-7" />
          </div>
          <div className="space-y-1">
            <p className="font-medium">Nenhuma ordem de serviço ainda</p>
            <p className="text-sm text-muted-foreground">Abra a primeira OS para começar.</p>
          </div>
          <Button onClick={() => navigate("/ordens-servico/nova")}>
            <Plus />
            Abrir OS
          </Button>
        </Card>
      )}

      {data && data.length > 0 && (
        <div className="space-y-3">
          {data.map((os, i) => (
            <Card
              key={os.id}
              style={{ animationDelay: `${i * 40}ms` }}
              className="group animate-in flex items-center gap-4 p-4 transition-all hover:-translate-y-0.5 hover:shadow-lift"
            >
              <button
                type="button"
                onClick={() => navigate(`/ordens-servico/${os.id}`)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-muted-foreground">{fmtOsNumero(os.numero)}</span>
                  <span className="truncate font-medium group-hover:underline">{os.clienteNome}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                  <span>{SERVICE_TYPE_LABELS[os.tipoServico]}</span>
                  {os.veiculoPlaca ? <span className="font-mono">{os.veiculoPlaca}</span> : null}
                  {os.inspetorNome ? <span>· {os.inspetorNome}</span> : null}
                </div>
              </button>

              <div className="hidden shrink-0 sm:block">
                <Badge variant={OS_STATUS_VARIANT[os.status]}>{OS_STATUS_LABELS[os.status]}</Badge>
              </div>

              <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                {ASSIGNABLE_STATUSES.has(os.status) && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={os.status === "atribuida" ? "Reatribuir" : "Atribuir"}
                    title={os.status === "atribuida" ? "Reatribuir" : "Atribuir a um inspetor"}
                    onClick={() => setAssigning(os)}
                  >
                    <UserPlus />
                  </Button>
                )}
                <Button variant="ghost" size="icon" aria-label="Editar" onClick={() => navigate(`/ordens-servico/${os.id}`)}>
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Excluir"
                  disabled={deletingId === os.id}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => handleDelete(os.id, os.numero)}
                >
                  <Trash2 />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {assigning && (
        <AssignDialog
          os={assigning}
          onClose={() => setAssigning(null)}
          onAssigned={() => {
            setAssigning(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

/**
 * Modal to hand an OS to an inspector: pick the inspector and the checklist
 * (filtered to the OS's service, plus generics), then call the atribuir action.
 * Self-contained overlay — the app has no Dialog primitive yet.
 */
function AssignDialog({
  os,
  onClose,
  onAssigned,
}: {
  os: OrdemServicoSummary;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const inspectorsQ = useAsync(listInspectors, []);
  const checklistsQ = useAsync(listChecklists, []);
  const [inspetorId, setInspetorId] = useState(os.inspetorId ?? "");
  const [checklistTemplateId, setChecklistTemplateId] = useState(os.checklistTemplateId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inspectors = inspectorsQ.data ?? [];
  const checklists = (checklistsQ.data ?? []).filter(
    (c) => c.isActive && (c.serviceType === os.tipoServico || c.serviceType == null),
  );

  async function handleAssign() {
    if (!inspetorId || !checklistTemplateId) {
      setError("Escolha o inspetor e o checklist.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await assignOrdem(os.id, { inspetorId, checklistTemplateId });
      onAssigned();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao atribuir.");
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <Card className="w-full max-w-md space-y-5 p-6" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-1">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {fmtOsNumero(os.numero)} · {SERVICE_TYPE_LABELS[os.tipoServico]}
          </p>
          <h2 className="text-lg font-semibold">Atribuir a um inspetor</h2>
          <p className="text-sm text-muted-foreground">
            {os.clienteNome} · {os.veiculoPlaca || os.veiculoChassi || "sem veículo"}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="assignInspetor">Inspetor responsável</Label>
          <Select id="assignInspetor" value={inspetorId} onChange={(e) => setInspetorId(e.target.value)}>
            <option value="">Selecione…</option>
            {inspectors.map((ins) => (
              <option key={ins.id} value={ins.id}>
                {ins.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="assignChecklist">Checklist da inspeção</Label>
          <Select
            id="assignChecklist"
            value={checklistTemplateId}
            onChange={(e) => setChecklistTemplateId(e.target.value)}
          >
            <option value="">Selecione…</option>
            {checklists.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.serviceType == null ? " (genérico)" : ""}
              </option>
            ))}
          </Select>
          {checklists.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Nenhum checklist ativo para este tipo de serviço.
            </p>
          )}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={handleAssign} disabled={saving}>
            {saving ? "Atribuindo…" : "Atribuir"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
