import { useState } from "react";
import { Plus, Trash2, Gauge } from "lucide-react";
import { createInstrument, deleteInstrument, listInstruments, updateInstrument } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function InstrumentsPage() {
  const { data, loading, error, reload } = useAsync(listInstruments, []);
  const [codigo, setCodigo] = useState("");
  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  async function add() {
    if (!codigo.trim() || !nome.trim()) {
      setAddError("Informe o código e o nome.");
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
      setAddError(e instanceof Error ? e.message : "Falha ao adicionar.");
    } finally {
      setAdding(false);
    }
  }

  async function remove(id: string, label: string) {
    if (!confirm(`Excluir o instrumento "${label}"?`)) return;
    try {
      await deleteInstrument(id);
      reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Falha ao excluir.");
    }
  }

  return (
    <div className="animate-in space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Instrumentos</h1>
        <p className="mt-1 text-sm text-muted-foreground">Registro dos equipamentos de medição referenciados pelas perguntas numéricas.</p>
      </div>

      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Código</label>
          <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="PI039" className="w-28" />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Nome</label>
          <Input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Frenômetro" className="w-56" />
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Tipo</label>
          <Input value={tipo} onChange={(e) => setTipo(e.target.value)} placeholder="Opcional" className="w-40" />
        </div>
        <Button onClick={add} disabled={adding}>
          <Plus />
          Adicionar
        </Button>
        {addError && <p className="w-full text-sm text-destructive">{addError}</p>}
      </Card>

      {loading && <div className="h-32 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {error && <p className="text-sm text-destructive">Falha ao carregar: {error.message}</p>}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <Gauge className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Nenhum instrumento cadastrado.</p>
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
  const [codigo, setCodigo] = useState(initialCodigo);
  const [nome, setNome] = useState(initialNome);
  const [tipo, setTipo] = useState(initialTipo ?? "");

  async function commit() {
    if (codigo === initialCodigo && nome === initialNome && tipo === (initialTipo ?? "")) return;
    try {
      await updateInstrument(id, { codigo: codigo.trim(), nome: nome.trim(), tipo: tipo.trim() || null });
      onSaved();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Falha ao salvar.");
    }
  }

  return (
    <Card className="flex items-center gap-3 p-3">
      <Input value={codigo} onChange={(e) => setCodigo(e.target.value)} onBlur={commit} className="w-28 font-mono text-xs" />
      <Input value={nome} onChange={(e) => setNome(e.target.value)} onBlur={commit} className="flex-1" />
      <Input value={tipo} onChange={(e) => setTipo(e.target.value)} onBlur={commit} placeholder="Tipo" className="w-40" />
      <Button variant="ghost" size="icon" aria-label="Excluir" className="text-muted-foreground hover:text-destructive" onClick={onRemove}>
        <Trash2 />
      </Button>
    </Card>
  );
}
