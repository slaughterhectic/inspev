import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus, Pencil, Trash2, Users, Mail, Wrench } from "lucide-react";
import { listInspectors, deleteInspector } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AccessBadge } from "@/components/AccessBadge";
import { cn, formatCpf } from "@/lib/utils";

export function InspectorsListPage() {
  const navigate = useNavigate();
  const { has } = useSession();
  const { data, loading, error, reload } = useAsync(listInspectors, []);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (!has("inspectors.manage")) {
    return <p className="text-sm text-muted-foreground">Sem permissão para ver inspetores.</p>;
  }

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Excluir o inspetor "${name}"? Esta ação não pode ser desfeita.`)) return;
    setDeletingId(id);
    try {
      await deleteInspector(id);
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
          <h1 className="text-3xl font-semibold tracking-tight">Inspetores</h1>
          <p className="text-sm text-muted-foreground">Quem realiza as inspeções em campo e seu acesso ao app.</p>
        </div>
        <Button onClick={() => navigate("/inspetores/novo")}>
          <Plus />
          Novo inspetor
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
          Não foi possível carregar os inspetores: {error.message}{" "}
          <button className="font-medium underline underline-offset-4" onClick={reload}>Tentar novamente</button>
        </Card>
      )}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <Users className="size-7" />
          </div>
          <div className="space-y-1">
            <p className="font-medium">Nenhum inspetor ainda</p>
            <p className="text-sm text-muted-foreground">Cadastre o primeiro inspetor para começar.</p>
          </div>
          <Button onClick={() => navigate("/inspetores/novo")}>
            <Plus />
            Cadastrar inspetor
          </Button>
        </Card>
      )}

      {data && data.length > 0 && (
        <div className="space-y-3">
          {data.map((ins, i) => (
            <Card
              key={ins.id}
              style={{ animationDelay: `${i * 40}ms` }}
              className="group animate-in flex items-center gap-4 p-4 transition-all hover:-translate-y-0.5 hover:shadow-lift"
            >
              <span
                className={cn("size-2.5 shrink-0 rounded-full", ins.accessStatus === "active" ? "bg-conforme" : "bg-muted-foreground/40")}
                title={ins.accessStatus === "active" ? "Acesso ativo" : "Sem acesso ativo"}
              />

              <button type="button" onClick={() => navigate(`/inspetores/${ins.id}`)} className="min-w-0 flex-1 text-left">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium group-hover:underline">{ins.name}</span>
                  {ins.isResponsavelTecnico && (
                    <Badge variant="secondary" title="Responsável Técnico">
                      <Wrench className="size-3" />
                      RT
                    </Badge>
                  )}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
                  <span>CPF {formatCpf(ins.cpf)}</span>
                  {ins.email ? (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="size-3.5" />
                      {ins.email}
                    </span>
                  ) : null}
                </div>
              </button>

              <div className="hidden shrink-0 sm:block">
                <AccessBadge status={ins.accessStatus} />
              </div>

              <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                <Button variant="ghost" size="icon" aria-label="Editar" onClick={() => navigate(`/inspetores/${ins.id}`)}>
                  <Pencil />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Excluir"
                  disabled={deletingId === ins.id}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => handleDelete(ins.id, ins.name)}
                >
                  <Trash2 />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
