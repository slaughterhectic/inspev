import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, CheckCircle2, Download, Gauge, Layers, ListChecks, Search } from "lucide-react";
import type { ChecklistLibraryEntry } from "@inspev/schema";
import { listChecklistLibrary, importLibraryTemplate, importAllLibraryTemplates } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const FAMILY_TINT: Record<string, string> = {
  CSV: "bg-primary/12 text-primary",
  CIV: "bg-atencao/12 text-atencao",
  CIPP: "bg-nao-conforme/12 text-nao-conforme",
  Mercosul: "bg-conforme/12 text-conforme",
  ANTT: "bg-sky-500/12 text-sky-400",
  Escolar: "bg-yellow-500/12 text-yellow-400",
  Cliente: "bg-fuchsia-500/12 text-fuchsia-400",
};

/**
 * The regulatory form library: each INSPEV/Inmetro paper form transcribed into
 * a ready checklist, importable with one click (or all at once).
 */
export function ChecklistLibrary({ canEdit, onImported }: { canEdit: boolean; onImported: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { data, loading, error, reload } = useAsync(listChecklistLibrary, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState<string | null>(null);

  const families = useMemo(() => [...new Set((data ?? []).map((e) => e.family))], [data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data ?? []).filter(
      (e) =>
        (!family || e.family === family) &&
        (!q || `${e.name} ${e.sourceForm} ${e.description}`.toLowerCase().includes(q)),
    );
  }, [data, query, family]);
  const pending = (data ?? []).filter((e) => !e.imported).length;

  async function importOne(entry: ChecklistLibraryEntry) {
    setBusy(entry.key);
    try {
      await importLibraryTemplate(entry.key);
      toast(t("library.importedToast", { name: entry.name }), "success");
      await reload();
      onImported();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setBusy(null);
    }
  }

  async function importAll() {
    setBusy("*");
    try {
      const { created } = await importAllLibraryTemplates();
      toast(t("library.importedAllToast", { count: created }), "success");
      await reload();
      onImported();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary">
            <BookOpen className="size-5" />
          </div>
          <div>
            <p className="font-semibold">{t("library.title")}</p>
            <p className="text-sm text-muted-foreground">{t("library.subtitle")}</p>
          </div>
        </div>
        {canEdit && (
          <Button onClick={importAll} disabled={busy !== null || pending === 0} className="shrink-0">
            <Download className="size-4" />
            {pending === 0 ? t("library.allImported") : t("library.importAll", { count: pending })}
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("library.search")} className="pl-9" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[null, ...families].map((f) => (
            <button
              key={f ?? "all"}
              type="button"
              onClick={() => setFamily(f)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                family === f ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:bg-accent",
              )}
            >
              {f ?? t("library.allFamilies")}
            </button>
          ))}
        </div>
      </div>

      {loading && !data && (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-36 animate-pulse rounded-xl border border-border/70 bg-muted/40" />
          ))}
        </div>
      )}
      {error && !data && <Card className="p-5 text-sm text-destructive">{error.message}</Card>}

      <div className="grid gap-3 md:grid-cols-2">
        {shown.map((e) => (
          <Card key={e.key} className="flex flex-col gap-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("rounded-md px-2 py-0.5 text-[11px] font-bold", FAMILY_TINT[e.family] ?? "bg-muted text-muted-foreground")}>
                    {e.family}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">{e.sourceForm}</span>
                </div>
                <p className="font-semibold leading-snug">{e.name}</p>
              </div>
              {e.imported && (
                <Badge variant="success" className="shrink-0">
                  <CheckCircle2 className="size-3.5" />
                  {t("library.installed")}
                </Badge>
              )}
            </div>
            <p className="line-clamp-2 text-xs text-muted-foreground">{e.description}</p>
            <div className="mt-auto flex items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><Layers className="size-3.5" />{t("library.stages", { count: e.stageCount })}</span>
                <span className="inline-flex items-center gap-1"><ListChecks className="size-3.5" />{t("library.items", { count: e.questionCount })}</span>
                {e.numericCount > 0 && (
                  <span className="inline-flex items-center gap-1"><Gauge className="size-3.5" />{t("library.measured", { count: e.numericCount })}</span>
                )}
              </div>
              {canEdit && !e.imported && (
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => importOne(e)}>
                  <Download className="size-3.5" />
                  {busy === e.key ? t("library.importing") : t("library.import")}
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
