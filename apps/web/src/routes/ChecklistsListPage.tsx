import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Plus, Pencil, Trash2, ClipboardList, ListChecks, Layers } from "lucide-react";
import { listChecklists, deleteChecklist, duplicateChecklist, fetchChecklistPdfBlobUrl } from "@/lib/api";
import { PdfLinkButton } from "@/components/PdfLinkButton";
import { Copy, FileText } from "lucide-react";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { useToast } from "@/components/ui/toast";
import { ConfirmModal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ChecklistLibrary } from "@/components/ChecklistLibrary";
import { BookOpen } from "lucide-react";

export function ChecklistsListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { has } = useSession();
  const { toast } = useToast();
  const { data, loading, error, reload } = useAsync(listChecklists, []);
  const [deletingItem, setDeletingItem] = useState<{ id: string; name: string } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [duplicating, setDuplicating] = useState<string | null>(null);
  async function duplicate(id: string, name: string) {
    setDuplicating(id);
    try {
      const copy = await duplicateChecklist(id);
      toast(t("checklists.duplicatedToast", { name }), "success");
      navigate(`/checklists/${copy.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setDuplicating(null);
    }
  }

  async function confirmDelete() {
    if (!deletingItem) return;
    setIsDeleting(true);
    try {
      await deleteChecklist(deletingItem.id);
      toast(t("checklists.deletedToast", { name: deletingItem.name }), "success");
      setDeletingItem(null);
      void reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : t("common.deleteError"), "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("checklists.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("checklists.subtitle")}</p>
        </div>
        {has("templates.edit") && (
          <Button onClick={() => navigate("/checklists/novo")} className="font-semibold shadow-xs">
            <Plus className="size-4" />
            {t("checklists.newChecklist")}
          </Button>
        )}
      </div>

      <Tabs defaultValue="mine">
        <TabsList>
          <TabsTrigger value="mine">
            <ListChecks className="size-4" />
            {t("library.myChecklists")}
          </TabsTrigger>
          <TabsTrigger value="library">
            <BookOpen className="size-4" />
            {t("library.tab")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="library">
          <ChecklistLibrary canEdit={has("templates.edit")} onImported={() => void reload()} />
        </TabsContent>
        <TabsContent value="mine" className="space-y-3">
      {loading && !data && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-border/70 bg-muted/40" />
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
            <ClipboardList className="size-7" />
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-lg">{t("checklists.noneYet")}</p>
            <p className="text-sm text-muted-foreground">{t("checklists.noneSubtitle")}</p>
          </div>
          {has("templates.edit") && (
            <Button onClick={() => navigate("/checklists/novo")}>
              <Plus className="size-4" />
              {t("checklists.newChecklist")}
            </Button>
          )}
        </Card>
      )}

      {data && data.length > 0 && (
        <div className="space-y-3">
          {data.map((chk, i) => (
            <Card
              key={chk.id}
              style={{ animationDelay: `${i * 30}ms` }}
              className="group flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:p-4.5 transition-all hover:border-primary/40 hover:bg-card/90 hover:shadow-md"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3.5">
                <span
                  className={cn(
                    "size-3 shrink-0 rounded-full",
                    chk.isActive ? "bg-conforme shadow-xs" : "bg-muted-foreground/40",
                  )}
                  title={chk.isActive ? t("checklists.active") : t("checklists.inactive")}
                />

                <Link to={`/checklists/${chk.id}`} className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-base group-hover:text-primary transition-colors">
                      {chk.name}
                    </span>
                    {!chk.isActive && <Badge variant="muted">{t("checklists.inactive")}</Badge>}
                    <Badge variant="secondary" className="font-mono text-xs">
                      v{chk.version}
                    </Badge>
                  </div>
                  {chk.sourceForm ? (
                    <p className="truncate font-mono text-xs text-muted-foreground">{chk.sourceForm}</p>
                  ) : null}
                  {chk.description ? (
                    <p className="truncate text-xs text-muted-foreground">{chk.description}</p>
                  ) : null}
                </Link>
              </div>

              <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-end">
                <Badge variant="outline" className="gap-1.5 font-medium text-xs">
                  <ListChecks className="size-3.5 text-primary" />
                  {t("checklists.questionCount", { count: chk.questionCount })}
                </Badge>

                <div className="flex items-center gap-0.5">
                  <PdfLinkButton
                    fetchUrl={() => fetchChecklistPdfBlobUrl(chk.id)}
                    title={t("checklists.previewPdf")}
                    className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <FileText className="size-4" />
                  </PdfLinkButton>
                {has("templates.edit") && (
                  <>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      title={t("checklists.duplicate")}
                      disabled={duplicating === chk.id}
                      onClick={() => void duplicate(chk.id, chk.name)}
                    >
                      <Copy className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      title={t("common.edit")}
                      onClick={() => navigate(`/checklists/${chk.id}`)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8 text-muted-foreground hover:text-destructive"
                      title={t("common.delete")}
                      onClick={() => setDeletingItem({ id: chk.id, name: chk.name })}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </>
                )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

        </TabsContent>
      </Tabs>

      <ConfirmModal
        open={!!deletingItem}
        title={t("dialogs.deleteTitle")}
        description={deletingItem ? t("checklists.deleteConfirmNamed", { name: deletingItem.name }) : ""}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        variant="danger"
        loading={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingItem(null)}
      />
    </div>
  );
}
