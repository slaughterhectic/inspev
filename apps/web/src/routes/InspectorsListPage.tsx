import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Plus, Pencil, Trash2, Users, Mail, Wrench } from "lucide-react";
import { listInspectors, deleteInspector } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { useToast } from "@/components/ui/toast";
import { ConfirmModal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AccessBadge } from "@/components/AccessBadge";
import { cn, formatCpf } from "@/lib/utils";

export function InspectorsListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { has } = useSession();
  const { toast } = useToast();
  const { data, loading, error, reload } = useAsync(listInspectors, []);
  const [deletingInspector, setDeletingInspector] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  if (!has("inspectors.manage")) {
    return <p className="text-sm text-muted-foreground">{t("common.error")}: {t("common.noPermission")}</p>;
  }

  async function confirmDelete() {
    if (!deletingInspector) return;
    setIsDeleting(true);
    try {
      await deleteInspector(deletingInspector.id);
      toast(t("inspectors.deletedToast", { name: deletingInspector.name }), "success");
      setDeletingInspector(null);
      void reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : t("inspectors.deleteError"), "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("inspectors.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("inspectors.subtitle")}</p>
        </div>
        <Button onClick={() => navigate("/inspetores/novo")} className="font-semibold shadow-xs">
          <Plus className="size-4" />
          {t("inspectors.newInspector")}
        </Button>
      </div>

      {loading && !data && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl border border-border/70 bg-muted/40" />
          ))}
        </div>
      )}

      {error && !data && (
        <Card className="p-6 text-sm text-destructive border-destructive/30 bg-destructive/[0.02]">
          {error.message}{" "}
          <button className="font-semibold underline underline-offset-4 ml-2" onClick={reload}>
            {t("common.retry")}
          </button>
        </Card>
      )}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-4 px-6 py-16 text-center border-dashed">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <Users className="size-7" />
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-lg">{t("inspectors.noneYet")}</p>
            <p className="text-sm text-muted-foreground">{t("inspectors.noneSubtitle")}</p>
          </div>
          <Button onClick={() => navigate("/inspetores/novo")}>
            <Plus className="size-4" />
            {t("inspectors.newInspector")}
          </Button>
        </Card>
      )}

      {data && data.length > 0 && (
        <div className="space-y-3">
          {data.map((ins, i) => (
            <Card
              key={ins.id}
              style={{ animationDelay: `${i * 30}ms` }}
              className="group flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:p-4.5 transition-all hover:border-primary/40 hover:bg-card/90 hover:shadow-md"
            >
              <button
                type="button"
                onClick={() => navigate(`/inspetores/${ins.id}`)}
                className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
              >
                <span
                  className={cn(
                    "size-3 shrink-0 rounded-full",
                    ins.accessStatus === "active" ? "bg-conforme shadow-xs" : "bg-muted-foreground/40",
                  )}
                  title={ins.accessStatus === "active" ? t("status.active") : t("status.none")}
                />

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-base group-hover:text-primary transition-colors">
                      {ins.name}
                    </span>
                    {ins.isResponsavelTecnico && (
                      <Badge variant="secondary" className="gap-1 font-semibold text-xs">
                        <Wrench className="size-3 text-primary" />
                        RT
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <span className="font-mono">CPF {formatCpf(ins.cpf)}</span>
                    {ins.email ? (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="size-3" />
                        {ins.email}
                      </span>
                    ) : null}
                  </div>
                </div>
              </button>

              <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
                <AccessBadge status={ins.accessStatus} />

                <div className="flex items-center gap-0.5">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    title={t("common.edit")}
                    onClick={() => navigate(`/inspetores/${ins.id}`)}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-8 text-muted-foreground hover:text-destructive"
                    title={t("common.delete")}
                    onClick={() => setDeletingInspector({ id: ins.id, name: ins.name })}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmModal
        open={!!deletingInspector}
        title={t("dialogs.deleteTitle")}
        description={deletingInspector ? t("inspectors.deleteConfirmNamed", { name: deletingInspector.name }) : ""}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        variant="danger"
        loading={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingInspector(null)}
      />
    </div>
  );
}
