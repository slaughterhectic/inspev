import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Camera,
  Layers,
  Ruler,
  ListChecks,
  Type,
  Table2,
  X,
  ChevronDown,
  ChevronRight,
} from "lucide-react";
import {
  expandGroupGenerator,
  NewChecklistTemplate,
  SERVICE_TYPE_LABELS,
  type ChecklistTemplate,
  type GroupGeneratorInput,
  type QuestionKind,
} from "@inspev/schema";
import { createChecklist, getChecklist, updateChecklist } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useFieldErrors } from "@/lib/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field-error";
import { cn } from "@/lib/utils";

interface QuestionDraft {
  key: string;
  kind: QuestionKind;
  text: string;
  photoSlots: string[];
  groupKey: string;
  rowLabel: string;
  columnLabel: string;
  // Numeric-only (meaningful when kind === "numerico"). Kept as strings so the
  // inputs stay controlled; parsed on submit.
  unit: string;
  decimals: string;
  min: string;
  max: string;
  code: string;
  instrumentCode: string;
}

interface StageDraft {
  key: string;
  name: string;
  questions: QuestionDraft[];
}

const emptyQuestion = (): QuestionDraft => ({
  key: crypto.randomUUID(),
  kind: "conformidade",
  text: "",
  photoSlots: [],
  groupKey: "",
  rowLabel: "",
  columnLabel: "",
  unit: "",
  decimals: "0",
  min: "",
  max: "",
  code: "",
  instrumentCode: "",
});

const emptyStage = (name: string): StageDraft => ({
  key: crypto.randomUUID(),
  name,
  questions: [emptyQuestion()],
});

/** Shape shared by a loaded `Question` and a generator-expanded `NewQuestion` —
 * both carry the same field names, so one mapper handles either source. */
type QuestionLike = {
  kind: QuestionKind;
  text: string;
  photoSlots: string[];
  groupKey: string | null;
  rowLabel: string | null;
  columnLabel: string | null;
  unit?: string;
  decimals?: number;
  min?: number | null;
  max?: number | null;
  code?: string | null;
  instrumentCode?: string | null;
};

function questionLikeToDraft(q: QuestionLike): QuestionDraft {
  return {
    ...emptyQuestion(),
    key: crypto.randomUUID(),
    kind: q.kind,
    text: q.text,
    photoSlots: q.photoSlots,
    groupKey: q.groupKey ?? "",
    rowLabel: q.rowLabel ?? "",
    columnLabel: q.columnLabel ?? "",
    ...(q.kind === "numerico"
      ? {
          unit: q.unit ?? "",
          decimals: String(q.decimals ?? 0),
          min: q.min == null ? "" : String(q.min),
          max: q.max == null ? "" : String(q.max),
          code: q.code ?? "",
          instrumentCode: q.instrumentCode ?? "",
        }
      : {}),
  };
}

function stagesFromTemplate(t: ChecklistTemplate): StageDraft[] {
  const stages = [...t.stages].sort((a, b) => a.position - b.position);
  const drafts: StageDraft[] = stages.map((s) => ({
    key: crypto.randomUUID(),
    name: s.name,
    questions: t.questions.filter((q) => q.stageId === s.id).map(questionLikeToDraft),
  }));
  const orphans = t.questions.filter((q) => !stages.some((s) => s.id === q.stageId));
  if (orphans.length > 0) {
    drafts.push({
      key: crypto.randomUUID(),
      name: drafts.length === 0 ? "Etapa 1" : "Outras perguntas",
      questions: orphans.map(questionLikeToDraft),
    });
  }
  return drafts.length > 0 ? drafts : [emptyStage("Etapa 1")];
}

function parseLimit(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function draftToNewQuestion(q: QuestionDraft) {
  const base = {
    text: q.text.trim(),
    photoSlots: q.photoSlots,
    groupKey: q.groupKey.trim() || null,
    rowLabel: q.rowLabel.trim() || null,
    columnLabel: q.columnLabel.trim() || null,
  };
  if (q.kind === "numerico") {
    return {
      ...base,
      kind: "numerico" as const,
      unit: q.unit.trim(),
      decimals: Number.parseInt(q.decimals, 10) || 0,
      min: parseLimit(q.min),
      max: parseLimit(q.max),
      code: q.code.trim() || null,
      instrumentCode: q.instrumentCode.trim() || null,
    };
  }
  if (q.kind === "texto_livre") {
    return { ...base, kind: "texto_livre" as const };
  }
  return { ...base, kind: "conformidade" as const };
}

const KIND_META: Record<QuestionKind, { icon: typeof Ruler; label: string }> = {
  conformidade: { icon: ListChecks, label: "Aprovado/Reprovado" },
  numerico: { icon: Ruler, label: "Numérico" },
  texto_livre: { icon: Type, label: "Texto livre" },
};

export function ChecklistEditorPage({ mode }: { mode: "create" | "edit" }) {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const loaded = useAsync(
    () => (mode === "edit" && id ? getChecklist(id) : Promise.resolve(null)),
    [mode, id],
  );

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sourceForm, setSourceForm] = useState("");
  const [serviceType, setServiceType] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [stages, setStages] = useState<StageDraft[]>([emptyStage("Etapa 1")]);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [groupModalStage, setGroupModalStage] = useState<number | null>(null);
  const { errors, validate, reset } = useFieldErrors();

  useEffect(() => {
    const t = loaded.data;
    if (!t) return;
    setName(t.name);
    setDescription(t.description ?? "");
    setSourceForm(t.sourceForm ?? "");
    setServiceType(t.serviceType ?? "");
    setIsActive(t.isActive);
    setStages(stagesFromTemplate(t));
  }, [loaded.data]);

  const questionCount = stages.reduce((n, s) => n + s.questions.length, 0);

  function mutate(fn: (draft: StageDraft[]) => StageDraft[]) {
    setStages((prev) => fn(prev.map((s) => ({ ...s, questions: [...s.questions] }))));
    reset();
  }

  function updateStageName(si: number, value: string) {
    setStages((prev) => prev.map((s, i) => (i === si ? { ...s, name: value } : s)));
  }

  function addStage() {
    mutate((s) => [...s, emptyStage(`Etapa ${s.length + 1}`)]);
  }

  function removeStage(si: number) {
    mutate((s) => s.filter((_, i) => i !== si));
  }

  function moveStage(si: number, delta: number) {
    mutate((s) => {
      const target = si + delta;
      if (target < 0 || target >= s.length) return s;
      [s[si], s[target]] = [s[target]!, s[si]!];
      return s;
    });
  }

  function addQuestion(si: number) {
    mutate((s) => s.map((st, i) => (i === si ? { ...st, questions: [...st.questions, emptyQuestion()] } : st)));
  }

  function addGeneratedQuestions(si: number, drafts: QuestionDraft[]) {
    mutate((s) => s.map((st, i) => (i === si ? { ...st, questions: [...st.questions, ...drafts] } : st)));
  }

  function updateQuestion(si: number, key: string, patch: Partial<QuestionDraft>) {
    setStages((prev) =>
      prev.map((s, i) =>
        i === si ? { ...s, questions: s.questions.map((q) => (q.key === key ? { ...q, ...patch } : q)) } : s,
      ),
    );
  }

  function removeQuestion(si: number, key: string) {
    mutate((s) => s.map((st, i) => (i === si ? { ...st, questions: st.questions.filter((q) => q.key !== key) } : st)));
  }

  function moveQuestion(si: number, qi: number, delta: number) {
    mutate((s) =>
      s.map((st, i) => {
        if (i !== si) return st;
        const qs = [...st.questions];
        const target = qi + delta;
        if (target < 0 || target >= qs.length) return st;
        [qs[qi], qs[target]] = [qs[target]!, qs[qi]!];
        return { ...st, questions: qs };
      }),
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const data = validate(NewChecklistTemplate, {
      name: name.trim(),
      description: description.trim() || null,
      sourceForm: sourceForm.trim() || null,
      serviceType: serviceType || null,
      isActive,
      stages: stages.map((s) => ({
        name: s.name.trim(),
        questions: s.questions.map(draftToNewQuestion),
      })),
    });
    if (!data) return;

    setSaving(true);
    try {
      if (mode === "edit" && id) {
        await updateChecklist(id, data);
      } else {
        await createChecklist(data);
      }
      navigate("/checklists");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Falha ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  if (mode === "edit" && loaded.loading) {
    return <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-muted/40" />;
  }
  if (mode === "edit" && loaded.error) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-destructive">Não foi possível carregar: {loaded.error.message}</p>
        <Button variant="outline" onClick={() => navigate("/checklists")}>
          <ArrowLeft />
          Voltar
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="animate-in space-y-8 pb-24">
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="icon" aria-label="Voltar" onClick={() => navigate("/checklists")}>
          <ArrowLeft />
        </Button>
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{mode === "edit" ? "Editar" : "Novo"}</p>
          <h1 className="text-2xl font-semibold tracking-tight">{name.trim() || "Checklist sem título"}</h1>
        </div>
      </div>

      <Card className="space-y-5 p-6">
        <div className="space-y-2">
          <Label htmlFor="name">Nome</Label>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!errors.name}
            placeholder="Ex.: Inspeção Veicular Básica"
            maxLength={200}
            autoFocus={mode === "create"}
          />
          <FieldError>{errors.name}</FieldError>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="serviceType">Tipo de serviço</Label>
            <Select id="serviceType" value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
              <option value="">Genérico (qualquer serviço)</option>
              {Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="sourceForm">Formulário de origem</Label>
            <Input
              id="sourceForm"
              value={sourceForm}
              onChange={(e) => setSourceForm(e.target.value)}
              placeholder="Ex.: FORM-TEC-001 rev. 08"
              maxLength={120}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          A OS sugere este checklist automaticamente quando o serviço for selecionado.
        </p>
        <div className="space-y-2">
          <Label htmlFor="description">Descrição</Label>
          <Textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Opcional — para que serve este checklist."
            maxLength={2000}
          />
        </div>
        <div className="flex items-center justify-between rounded-lg bg-muted/50 px-4 py-3">
          <div>
            <Label htmlFor="active">Ativo</Label>
            <p className="text-sm text-muted-foreground">Disponível para os operadores em campo.</p>
          </div>
          <Switch id="active" checked={isActive} onCheckedChange={setIsActive} aria-label="Ativo" />
        </div>
      </Card>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">Etapas</h2>
            <p className="text-sm text-muted-foreground">
              {stages.length} {stages.length === 1 ? "etapa" : "etapas"} · {questionCount} {questionCount === 1 ? "pergunta" : "perguntas"}. O operador preenche uma etapa por vez.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={addStage}>
            <Layers />
            Adicionar etapa
          </Button>
        </div>

        <FieldError>{errors.stages}</FieldError>

        {stages.map((stage, si) => (
          <Card key={stage.key} className="space-y-4 p-5">
            <div className="flex items-start gap-3">
              <div className="mt-1.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-sm font-semibold text-primary">
                {si + 1}
              </div>
              <div className="flex-1 space-y-1.5">
                <Input
                  value={stage.name}
                  onChange={(e) => updateStageName(si, e.target.value)}
                  aria-invalid={!!errors[`stages.${si}.name`]}
                  placeholder="Nome da etapa (ex.: Freios)"
                  maxLength={200}
                  className="font-medium"
                />
                <FieldError>{errors[`stages.${si}.name`]}</FieldError>
              </div>
              <div className="flex shrink-0 gap-0.5">
                <Button type="button" variant="ghost" size="icon" aria-label="Mover etapa para cima" disabled={si === 0} onClick={() => moveStage(si, -1)}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Mover etapa para baixo" disabled={si === stages.length - 1} onClick={() => moveStage(si, 1)}>
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remover etapa"
                  disabled={stages.length === 1}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => removeStage(si)}
                >
                  <Trash2 />
                </Button>
              </div>
            </div>

            <div className="space-y-3 border-l-2 border-border/60 pl-4">
              {stage.questions.map((q, qi) => (
                <QuestionEditor
                  key={q.key}
                  q={q}
                  qi={qi}
                  si={si}
                  errors={errors}
                  isFirst={qi === 0}
                  isLast={qi === stage.questions.length - 1}
                  onChange={(patch) => updateQuestion(si, q.key, patch)}
                  onRemove={() => removeQuestion(si, q.key)}
                  onMove={(delta) => moveQuestion(si, qi, delta)}
                  canRemove={stage.questions.length > 1}
                />
              ))}
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => addQuestion(si)}>
                  <Plus />
                  Adicionar pergunta
                </Button>
                <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => setGroupModalStage(si)}>
                  <Table2 />
                  Gerar tabela (eixos/compartimentos)
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      {groupModalStage != null && (
        <GroupGeneratorModal
          onClose={() => setGroupModalStage(null)}
          onGenerate={(drafts) => {
            addGeneratedQuestions(groupModalStage, drafts);
            setGroupModalStage(null);
          }}
        />
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3">
          <p className="text-sm text-destructive">{submitError}</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" variant="ghost" onClick={() => navigate("/checklists")}>Cancelar</Button>
            <Button type="submit" disabled={saving}>{saving ? "Salvando…" : mode === "edit" ? "Salvar alterações" : "Criar checklist"}</Button>
          </div>
        </div>
      </div>
    </form>
  );
}

const QUICK_PHOTO_PRESETS = [
  "Foto do item",
  "Visão geral",
  "Detalhe / Avaria",
  "Chassi",
  "Placa",
  "Painel / Hodômetro",
];

function PhotoSlotsEditor({ slots, onChange }: { slots: string[]; onChange: (slots: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const isRequired = slots.length > 0;

  function add(value?: string) {
    const v = (value || draft).trim();
    if (!v || slots.includes(v)) return;
    onChange([...slots, v]);
    if (!value) setDraft("");
  }

  function toggleRequirePhoto() {
    if (isRequired) {
      onChange([]);
    } else {
      onChange(["Foto do item"]);
    }
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-border/80 bg-muted/20 p-3.5 transition-colors">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Camera className={cn("size-4", isRequired ? "text-amber-400" : "text-muted-foreground")} />
          <Label className="text-xs font-semibold cursor-pointer text-foreground" onClick={toggleRequirePhoto}>
            Exigir foto nesta verificação
          </Label>
        </div>
        <button
          type="button"
          onClick={toggleRequirePhoto}
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-bold transition-all border",
            isRequired
              ? "bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-xs"
              : "bg-muted text-muted-foreground border-border hover:bg-accent hover:text-foreground",
          )}
        >
          {isRequired ? "Foto obrigatória" : "Sem foto (opcional)"}
        </button>
      </div>

      {/* Preset quick buttons */}
      <div className="space-y-1.5">
        <p className="text-[11px] text-muted-foreground font-medium">Sugestões rápidas de fotos:</p>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PHOTO_PRESETS.map((p) => {
            const has = slots.includes(p);
            return (
              <button
                key={p}
                type="button"
                onClick={() => (has ? onChange(slots.filter((x) => x !== p)) : add(p))}
                className={cn(
                  "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-all border",
                  has
                    ? "border-amber-500/50 bg-amber-500/20 text-amber-300 font-bold shadow-xs"
                    : "border-border/80 bg-card text-muted-foreground hover:border-primary/50 hover:text-foreground",
                )}
              >
                {has ? "✓" : "+"} {p}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active photo slots badges */}
      {slots.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-border/50">
          {slots.map((s) => (
            <span
              key={s}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-300 shadow-xs"
            >
              <Camera className="size-3 text-amber-400" />
              {s}
              <button
                type="button"
                onClick={() => onChange(slots.filter((x) => x !== s))}
                aria-label={`Remover ${s}`}
                className="hover:text-white transition-colors"
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Custom text input */}
      <div className="flex gap-2 pt-1">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Outro ângulo ou foto personalizada (ex.: Detalhe do pneu)…"
          maxLength={80}
          className="h-8 text-xs bg-card"
        />
        <Button type="button" variant="outline" size="sm" onClick={() => add()} className="h-8 text-xs font-semibold shrink-0">
          Adicionar
        </Button>
      </div>
    </div>
  );
}

function QuestionEditor({
  q,
  qi,
  si,
  errors,
  isFirst,
  isLast,
  canRemove,
  onChange,
  onRemove,
  onMove,
}: {
  q: QuestionDraft;
  qi: number;
  si: number;
  errors: Record<string, string>;
  isFirst: boolean;
  isLast: boolean;
  canRemove: boolean;
  onChange: (patch: Partial<QuestionDraft>) => void;
  onRemove: () => void;
  onMove: (delta: number) => void;
}) {
  const [tableOpen, setTableOpen] = useState(Boolean(q.groupKey));
  const prefix = `stages.${si}.questions.${qi}`;

  return (
    <div className="flex items-start gap-3">
      <div className="mt-2 flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
        {qi + 1}
      </div>
      <div className="flex-1 space-y-1.5">
        <div className="space-y-1.5">
          <Input
            value={q.text}
            onChange={(e) => onChange({ text: e.target.value })}
            aria-invalid={!!errors[`${prefix}.text`]}
            placeholder={q.kind === "numerico" ? "Ex.: Profundidade do sulco — 1º eixo esquerdo" : "Ex.: Pneus em bom estado?"}
            maxLength={500}
          />
          <FieldError>{errors[`${prefix}.text`]}</FieldError>
        </div>

        <div className="inline-flex rounded-lg border border-border p-0.5">
          {(Object.keys(KIND_META) as QuestionKind[]).map((k) => {
            const { icon: Icon, label } = KIND_META[k];
            return (
              <button
                key={k}
                type="button"
                onClick={() => onChange({ kind: k })}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  q.kind === k ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent",
                )}
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        {q.kind === "numerico" && (
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-6">
            <div className="space-y-1">
              <Label className="text-xs">Unidade</Label>
              <Input value={q.unit} onChange={(e) => onChange({ unit: e.target.value })} placeholder="mm" maxLength={20} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Casas dec.</Label>
              <Input type="number" min={0} max={6} value={q.decimals} onChange={(e) => onChange({ decimals: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Mínimo</Label>
              <Input value={q.min} onChange={(e) => onChange({ min: e.target.value })} aria-invalid={!!errors[`${prefix}.min`]} placeholder="—" inputMode="decimal" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Máximo</Label>
              <Input value={q.max} onChange={(e) => onChange({ max: e.target.value })} placeholder="—" inputMode="decimal" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Código (laudo)</Label>
              <Input value={q.code} onChange={(e) => onChange({ code: e.target.value })} placeholder="sulco.eixo1.esq" maxLength={80} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Instrumento</Label>
              <Input value={q.instrumentCode} onChange={(e) => onChange({ instrumentCode: e.target.value })} placeholder="PI039" maxLength={40} />
            </div>
            <p className="col-span-2 text-xs text-muted-foreground sm:col-span-6">
              Fora de [mín, máx] o item é Reprovado. Deixe em branco para não limitar. O código liga a medição ao campo do laudo.
            </p>
            <FieldError>{errors[`${prefix}.min`]}</FieldError>
          </div>
        )}

        <PhotoSlotsEditor slots={q.photoSlots} onChange={(photoSlots) => onChange({ photoSlots })} />

        <button
          type="button"
          onClick={() => setTableOpen((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          {tableOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
          Parte de uma tabela (eixo/compartimento)
        </button>
        {tableOpen && (
          <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/30 p-3">
            <div className="space-y-1">
              <Label className="text-xs">Grupo (groupKey)</Label>
              <Input value={q.groupKey} onChange={(e) => onChange({ groupKey: e.target.value })} placeholder="pneu.sulco" maxLength={80} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Linha</Label>
              <Input value={q.rowLabel} onChange={(e) => onChange({ rowLabel: e.target.value })} placeholder="Eixo 1" maxLength={60} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Coluna</Label>
              <Input value={q.columnLabel} onChange={(e) => onChange({ columnLabel: e.target.value })} placeholder="Esquerdo" maxLength={60} />
            </div>
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-0.5">
        <Button type="button" variant="ghost" size="icon" aria-label="Mover para cima" disabled={isFirst} onClick={() => onMove(-1)}>
          <ArrowUp />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label="Mover para baixo" disabled={isLast} onClick={() => onMove(1)}>
          <ArrowDown />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Remover pergunta"
          disabled={!canRemove}
          className="text-muted-foreground hover:text-destructive"
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>
    </div>
  );
}

/** Builds a `groupKey` table (e.g. per-axle/per-compartment measurements) from
 * row/column labels + a text template instead of hand-adding each question. */
function GroupGeneratorModal({
  onClose,
  onGenerate,
}: {
  onClose: () => void;
  onGenerate: (drafts: QuestionDraft[]) => void;
}) {
  const [groupKey, setGroupKey] = useState("");
  const [rowLabels, setRowLabels] = useState("Eixo 1, Eixo 2");
  const [columnLabels, setColumnLabels] = useState("Esquerdo, Direito");
  const [textTemplate, setTextTemplate] = useState("Sulco — {row} {col}");
  const [kind, setKind] = useState<"conformidade" | "numerico">("numerico");
  const [unit, setUnit] = useState("mm");
  const [decimals, setDecimals] = useState("1");
  const [min, setMin] = useState("1.6");
  const [max, setMax] = useState("");
  const [codeTemplate, setCodeTemplate] = useState("pneu.sulco.{row}.{col}");
  const [error, setError] = useState<string | null>(null);

  function splitList(s: string): string[] {
    return s.split(",").map((x) => x.trim()).filter(Boolean);
  }

  function handleGenerate() {
    const rows = splitList(rowLabels);
    const cols = splitList(columnLabels);
    if (!groupKey.trim() || rows.length === 0 || cols.length === 0 || !textTemplate.trim()) {
      setError("Preencha o grupo, ao menos uma linha, uma coluna e o texto do item.");
      return;
    }
    const input: GroupGeneratorInput = {
      groupKey: groupKey.trim(),
      rowLabels: rows,
      columnLabels: cols,
      textTemplate: textTemplate.trim(),
      kind,
      ...(kind === "numerico"
        ? {
            unit: unit.trim(),
            decimals: Number.parseInt(decimals, 10) || 0,
            min: parseLimit(min),
            max: parseLimit(max),
            codeTemplate: codeTemplate.trim() || undefined,
          }
        : {}),
    };
    const generated = expandGroupGenerator(input).map(questionLikeToDraft);
    onGenerate(generated);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" onClick={onClose}>
      <Card className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 className="text-lg font-semibold">Gerar tabela (eixos/compartimentos)</h2>
          <p className="text-sm text-muted-foreground">Cria uma pergunta por linha × coluna, já agrupada como tabela no preenchimento, no laudo e no PDF.</p>
        </div>

        <div className="space-y-2">
          <Label>Grupo (groupKey)</Label>
          <Input value={groupKey} onChange={(e) => setGroupKey(e.target.value)} placeholder="pneu.sulco" maxLength={80} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>Linhas (separadas por vírgula)</Label>
            <Input value={rowLabels} onChange={(e) => setRowLabels(e.target.value)} placeholder="Eixo 1, Eixo 2" />
          </div>
          <div className="space-y-2">
            <Label>Colunas (separadas por vírgula)</Label>
            <Input value={columnLabels} onChange={(e) => setColumnLabels(e.target.value)} placeholder="Esquerdo, Direito" />
          </div>
        </div>
        <div className="space-y-2">
          <Label>Texto do item</Label>
          <Input value={textTemplate} onChange={(e) => setTextTemplate(e.target.value)} placeholder="Sulco — {row} {col}" />
          <p className="text-xs text-muted-foreground">Use {"{row}"} e {"{col}"} — serão substituídos por cada célula.</p>
        </div>

        <div className="inline-flex rounded-lg border border-border p-0.5">
          {(["numerico", "conformidade"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                kind === k ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent",
              )}
            >
              {KIND_META[k].label}
            </button>
          ))}
        </div>

        {kind === "numerico" && (
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-5">
            <div className="space-y-1">
              <Label className="text-xs">Unidade</Label>
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Casas dec.</Label>
              <Input type="number" value={decimals} onChange={(e) => setDecimals(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Mínimo</Label>
              <Input value={min} onChange={(e) => setMin(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Máximo</Label>
              <Input value={max} onChange={(e) => setMax(e.target.value)} />
            </div>
            <div className="col-span-2 space-y-1 sm:col-span-1">
              <Label className="text-xs">Código (modelo)</Label>
              <Input value={codeTemplate} onChange={(e) => setCodeTemplate(e.target.value)} placeholder="pneu.sulco.{row}.{col}" />
            </div>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="button" onClick={handleGenerate}>Gerar perguntas</Button>
        </div>
      </Card>
    </div>
  );
}
