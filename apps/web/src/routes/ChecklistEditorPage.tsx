import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUp, ArrowDown, Plus, Trash2, Camera, Layers, Ruler, ListChecks } from "lucide-react";
import {
  NewChecklistTemplate,
  SERVICE_TYPE_LABELS,
  type ChecklistTemplate,
  type QuestionKind,
} from "@inspec/schema";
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
  photoRequired: boolean;
  // Numeric config (only meaningful when kind === "numerico"). Kept as strings
  // so the inputs stay controlled; parsed on submit.
  unit: string;
  decimals: string;
  min: string;
  max: string;
  code: string;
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
  photoRequired: false,
  unit: "",
  decimals: "0",
  min: "",
  max: "",
  code: "",
});

const emptyStage = (name: string): StageDraft => ({
  key: crypto.randomUUID(),
  name,
  questions: [emptyQuestion()],
});

/** Rebuild an editable question draft from a loaded (union-typed) question. */
function questionToDraft(q: ChecklistTemplate["questions"][number]): QuestionDraft {
  return {
    ...emptyQuestion(),
    key: crypto.randomUUID(),
    kind: q.kind,
    text: q.text,
    photoRequired: q.photoRequired,
    ...(q.kind === "numerico"
      ? {
          unit: q.unit,
          decimals: String(q.decimals),
          min: q.min == null ? "" : String(q.min),
          max: q.max == null ? "" : String(q.max),
          code: q.code ?? "",
        }
      : {}),
  };
}

/** Rebuild editable stage drafts from a loaded template (grouping by stageId). */
function stagesFromTemplate(t: ChecklistTemplate): StageDraft[] {
  const stages = [...t.stages].sort((a, b) => a.position - b.position);
  const drafts: StageDraft[] = stages.map((s) => ({
    key: crypto.randomUUID(),
    name: s.name,
    questions: t.questions.filter((q) => q.stageId === s.id).map(questionToDraft),
  }));
  // Any question without a matching stage (legacy/orphan) lands in a fallback stage.
  const orphans = t.questions.filter((q) => !stages.some((s) => s.id === q.stageId));
  if (orphans.length > 0) {
    drafts.push({
      key: crypto.randomUUID(),
      name: drafts.length === 0 ? "Etapa 1" : "Outras perguntas",
      questions: orphans.map(questionToDraft),
    });
  }
  return drafts.length > 0 ? drafts : [emptyStage("Etapa 1")];
}

/** Parse a numeric-config text field into a number, or null when blank/invalid. */
function parseLimit(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Build the schema input for a question from its editable draft. */
function draftToNewQuestion(q: QuestionDraft) {
  if (q.kind === "numerico") {
    return {
      kind: "numerico" as const,
      text: q.text.trim(),
      photoRequired: q.photoRequired,
      unit: q.unit.trim(),
      decimals: Number.parseInt(q.decimals, 10) || 0,
      min: parseLimit(q.min),
      max: parseLimit(q.max),
      code: q.code.trim() || null,
    };
  }
  return { kind: "conformidade" as const, text: q.text.trim(), photoRequired: q.photoRequired };
}

export function ChecklistEditorPage({ mode }: { mode: "create" | "edit" }) {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const loaded = useAsync(
    () => (mode === "edit" && id ? getChecklist(id) : Promise.resolve(null)),
    [mode, id],
  );

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [serviceType, setServiceType] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [stages, setStages] = useState<StageDraft[]>([emptyStage("Etapa 1")]);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { errors, validate, reset } = useFieldErrors();

  useEffect(() => {
    const t = loaded.data;
    if (!t) return;
    setName(t.name);
    setDescription(t.description ?? "");
    setServiceType(t.serviceType ?? "");
    setIsActive(t.isActive);
    setStages(stagesFromTemplate(t));
  }, [loaded.data]);

  const questionCount = stages.reduce((n, s) => n + s.questions.length, 0);

  // Field errors are keyed by index (stages.i.questions.j.…); any structural
  // change shifts those indices, so we drop them wholesale on add/move/remove.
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

  function updateQuestion(si: number, key: string, patch: Partial<QuestionDraft>) {
    setStages((prev) =>
      prev.map((s, i) =>
        i === si
          ? { ...s, questions: s.questions.map((q) => (q.key === key ? { ...q, ...patch } : q)) }
          : s,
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
      serviceType: serviceType || null,
      isActive,
      stages: stages.map((s) => ({
        name: s.name.trim(),
        questions: s.questions.map(draftToNewQuestion),
      })),
    });
    if (!data) return; // field-level errors are now shown inline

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
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {mode === "edit" ? "Editar" : "Novo"}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {name.trim() || "Checklist sem título"}
          </h1>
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
        <div className="space-y-2">
          <Label htmlFor="serviceType">Tipo de serviço</Label>
          <Select id="serviceType" value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
            <option value="">Genérico (qualquer serviço)</option>
            {Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted-foreground">
            A OS sugere este checklist automaticamente quando o serviço for selecionado.
          </p>
        </div>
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
              {stages.length} {stages.length === 1 ? "etapa" : "etapas"} · {questionCount}{" "}
              {questionCount === 1 ? "pergunta" : "perguntas"}. O operador preenche uma etapa por vez.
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
                <div key={q.key} className="flex items-start gap-3">
                  <div className="mt-2 flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground">
                    {qi + 1}
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <div className="space-y-1.5">
                      <Input
                        value={q.text}
                        onChange={(e) => updateQuestion(si, q.key, { text: e.target.value })}
                        aria-invalid={!!errors[`stages.${si}.questions.${qi}.text`]}
                        placeholder={
                          q.kind === "numerico"
                            ? "Ex.: Profundidade do sulco — 1º eixo esquerdo"
                            : "Ex.: Pneus em bom estado?"
                        }
                        maxLength={500}
                      />
                      <FieldError>{errors[`stages.${si}.questions.${qi}.text`]}</FieldError>
                    </div>

                    {/* Question type: A/R/NA judgement vs. a measured number. */}
                    <div className="inline-flex rounded-lg border border-border p-0.5">
                      {(["conformidade", "numerico"] as const).map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => updateQuestion(si, q.key, { kind: k })}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                            q.kind === k
                              ? "bg-primary/12 text-primary"
                              : "text-muted-foreground hover:bg-accent",
                          )}
                        >
                          {k === "numerico" ? <Ruler className="size-3.5" /> : <ListChecks className="size-3.5" />}
                          {k === "numerico" ? "Numérico" : "Aprovado/Reprovado"}
                        </button>
                      ))}
                    </div>

                    {q.kind === "numerico" && (
                      <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-5">
                        <div className="space-y-1">
                          <Label className="text-xs">Unidade</Label>
                          <Input
                            value={q.unit}
                            onChange={(e) => updateQuestion(si, q.key, { unit: e.target.value })}
                            aria-invalid={!!errors[`stages.${si}.questions.${qi}.unit`]}
                            placeholder="mm"
                            maxLength={20}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Casas dec.</Label>
                          <Input
                            type="number"
                            min={0}
                            max={6}
                            value={q.decimals}
                            onChange={(e) => updateQuestion(si, q.key, { decimals: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Mínimo</Label>
                          <Input
                            value={q.min}
                            onChange={(e) => updateQuestion(si, q.key, { min: e.target.value })}
                            aria-invalid={!!errors[`stages.${si}.questions.${qi}.min`]}
                            placeholder="—"
                            inputMode="decimal"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Máximo</Label>
                          <Input
                            value={q.max}
                            onChange={(e) => updateQuestion(si, q.key, { max: e.target.value })}
                            placeholder="—"
                            inputMode="decimal"
                          />
                        </div>
                        <div className="col-span-2 space-y-1 sm:col-span-1">
                          <Label className="text-xs">Código (laudo)</Label>
                          <Input
                            value={q.code}
                            onChange={(e) => updateQuestion(si, q.key, { code: e.target.value })}
                            placeholder="sulco.eixo1.esq"
                            maxLength={80}
                          />
                        </div>
                        <p className="col-span-2 text-xs text-muted-foreground sm:col-span-5">
                          Fora de [mín, máx] o item é Reprovado. Deixe em branco para não limitar. O código liga a medição ao campo do laudo.
                        </p>
                        <FieldError>{errors[`stages.${si}.questions.${qi}.min`]}</FieldError>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => updateQuestion(si, q.key, { photoRequired: !q.photoRequired })}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm transition-colors",
                        q.photoRequired
                          ? "border-transparent bg-conforme/12 text-conforme"
                          : "border-border text-muted-foreground hover:bg-accent",
                      )}
                    >
                      <Camera className="size-3.5" />
                      {q.photoRequired ? "Foto obrigatória" : "Foto opcional"}
                    </button>
                  </div>
                  <div className="flex shrink-0 flex-col gap-0.5">
                    <Button type="button" variant="ghost" size="icon" aria-label="Mover para cima" disabled={qi === 0} onClick={() => moveQuestion(si, qi, -1)}>
                      <ArrowUp />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" aria-label="Mover para baixo" disabled={qi === stage.questions.length - 1} onClick={() => moveQuestion(si, qi, 1)}>
                      <ArrowDown />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remover pergunta"
                      disabled={stage.questions.length === 1}
                      className="text-muted-foreground hover:text-destructive"
                      onClick={() => removeQuestion(si, q.key)}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
              ))}
              <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => addQuestion(si)}>
                <Plus />
                Adicionar pergunta
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3">
          <p className="text-sm text-destructive">{submitError}</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" variant="ghost" onClick={() => navigate("/checklists")}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando…" : mode === "edit" ? "Salvar alterações" : "Criar checklist"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
