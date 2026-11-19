import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Pencil, Trash2, ClipboardList, ListChecks } from "lucide-react";
import { listChecklists, deleteChecklist } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function ChecklistsListPage() {
  const navigate = useNavigate();
  const { has } = useSession();
  const { data, loading, error, reload } = useAsync(listChecklists, []);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Excluir o checklist "${name}"? Esta ação não pode ser desfeita.`)) return;
    setDeletingId(id);
    try {
      await deleteChecklist(id);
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
          <h1 className="text-3xl font-semibold tracking-tight">Checklists</h1>
          <p className="text-sm text-muted-foreground">
            Modelos de inspeção que os operadores preenchem em campo.
          </p>
        </div>
        {has("templates.edit") && (
          <Button onClick={() => navigate("/checklists/novo")}>
            <Plus />
            Novo checklist
          </Button>
        )}
      </div>

      {loading && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[88px] animate-pulse rounded-xl border border-border/70 bg-muted/40" />
          ))}
        </div>
      )}

      {error && (
        <Card className="p-6 text-sm text-destructive">
          Não foi possível carregar os checklists: {error.message}{" "}
          <button className="font-medium underline underline-offset-4" onClick={reload}>Tentar novamente</button>
        </Card>
      )}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <ClipboardList className="size-7" />
          </div>
          <div className="space-y-1">
            <p className="font-medium">Nenhum checklist ainda</p>
            <p className="text-sm text-muted-foreground">Crie o primeiro modelo de inspeção para começar.</p>
          </div>
          {has("templates.edit") && (
            <Button onClick={() => navigate("/checklists/novo")}>
              <Plus />
              Criar checklist
            </Button>
          )}
        </Card>
      )}

      {data && data.length > 0 && (
        <div className="space-y-3">
          {data.map((t, i) => (
            <Card
              key={t.id}
              style={{ animationDelay: `${i * 40}ms` }}
              className="group animate-in flex items-center gap-4 p-4 transition-all hover:-translate-y-0.5 hover:shadow-lift"
            >
              <span
                className={cn("size-2.5 shrink-0 rounded-full", t.isActive ? "bg-conforme" : "bg-muted-foreground/40")}
                title={t.isActive ? "Ativo" : "Inativo"}
              />

              <Link to={`/checklists/${t.id}`} className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium group-hover:underline">{t.name}</span>
                  {!t.isActive && <Badge variant="muted">Inativo</Badge>}
                </div>
                {t.sourceForm ? (
                  <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{t.sourceForm}</p>
                ) : null}
                {t.description ? (
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">{t.description}</p>
                ) : (
                  <p className="mt-0.5 text-sm text-muted-foreground/60">Sem descrição</p>
                )}
              </Link>

              <div className="hidden shrink-0 items-center gap-2 sm:flex">
                <Badge variant="secondary">
                  <ListChecks className="size-3" />
                  {t.questionCount} {t.questionCount === 1 ? "pergunta" : "perguntas"}
                </Badge>
                <Badge variant="outline">v{t.version}</Badge>
              </div>

              {has("templates.edit") && (
                <div className="flex shrink-0 items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                  <Button variant="ghost" size="icon" aria-label="Editar" onClick={() => navigate(`/checklists/${t.id}`)}>
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Excluir"
                    disabled={deletingId === t.id}
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => handleDelete(t.id, t.name)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
