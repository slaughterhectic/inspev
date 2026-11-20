import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus, Trash2, Gauge } from "lucide-react";
import { createInstrument, deleteInstrument, listInstruments, updateInstrument } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function InstrumentsPage() {
  const { t } = useTranslation();
  const { data, loading, error, reload } = useAsync(listInstruments, []);
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  async function add() {
    if (!codigo.trim() || !nome.trim()) {
      setAddError(t("instruments.addMissingFields"));
      return;
    }
    setAdding(true);
    setAddError(null);
    try {
      await createInstrument({ codigo: codigo.trim(), nome: nome.trim(), tipo: tipo.trim() || null });
      setCodigo("");
      setNome("");
      setTipo("");
      reload();
    } catch (e) {
      setAddError(e instanceof Error ? e.message : t("instruments.addError"));
    } finally {
      setAdding(false);
    }
  }

  async function remove(id: string, label: string) {
    if (!confirm(t("instruments.removeConfirm", { label }))) return;
    try {
      await deleteInstrument(id);
      reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : t("instruments.removeError"));
    }
  }

  return (
    <div className="animate-in space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("instruments.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("instruments.subtitle")}</p>
      </div>

      <Card className="p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("instruments.code")}</label>
            <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="PI039" className="w-full" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("instruments.name")}</label>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Frenômetro" className="w-full" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("instruments.type")}</label>
            <Input value={tipo} onChange={(e) => setTipo(e.target.value)} placeholder={t("instruments.typePlaceholder")} className="w-full" />
          </div>
        </div>
        <div className="flex justify-end">
          <Button onClick={add} disabled={adding} className="w-full sm:w-auto font-semibold">
            <Plus />
            {t("instruments.add")}
          </Button>
        </div>
        {addError && <p className="text-sm text-destructive">{addError}</p>}
      </Card>

      {loading && <div className="h-32 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {error && <p className="text-sm text-destructive">{t("common.loadError", { message: error.message })}</p>}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <Gauge className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t("instruments.noneYet")}</p>
        </Card>
      )}

      <div className="space-y-2">
        {data?.map((i) => (
          <InstrumentRow key={i.id} id={i.id} codigo={i.codigo} nome={i.nome} tipo={i.tipo} onRemove={() => remove(i.id, i.nome)} onSaved={reload} />
        ))}
      </div>
    </div>
  );
}

function InstrumentRow({
  id,
  codigo: initialCodigo,
  nome: initialNome,
  tipo: initialTipo,
  onRemove,
  onSaved,
}: {
  id: string;
  codigo: string;
  nome: string;
  tipo: string | null;
  onRemove: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [codigo, setCodigo] = useState(initialCodigo);
  const [nome, setNome] = useState(initialNome);
  const [tipo, setTipo] = useState(initialTipo ?? "");

  async function commit() {
    if (codigo === initialCodigo && nome === initialNome && tipo === (initialTipo ?? "")) return;
    try {
      await updateInstrument(id, { codigo: codigo.trim(), nome: nome.trim(), tipo: tipo.trim() || null });
      onSaved();
    } catch (e) {
      alert(e instanceof Error ? e.message : t("instruments.saveError"));
    }
  }

  return (
    <Card className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
      <div className="flex items-center gap-2 flex-1">
        <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} onBlur={commit} className="w-24 shrink-0 font-mono text-xs sm:w-28" />
        <Input value={nome} onChange={(e) => setNome(e.target.value)} onBlur={commit} className="flex-1" />
      </div>
      <div className="flex items-center gap-2">
        <Input value={tipo} onChange={(e) => setTipo(e.target.value)} onBlur={commit} placeholder={t("instruments.type")} className="flex-1 sm:w-40" />
        <Button variant="ghost" size="icon" aria-label={t("instruments.remove")} className="shrink-0 text-muted-foreground hover:text-destructive" onClick={onRemove}>
          <Trash2 />
        </Button>
      </div>
    </Card>
  );
}
