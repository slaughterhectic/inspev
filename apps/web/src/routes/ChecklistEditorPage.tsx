import { PdfLinkButton } from "@/components/PdfLinkButton";
import { fetchChecklistPdfBlobUrl } from "@/lib/api";
import { FileText } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
  FlaskConical,
} from "lucide-react";
import { ExperimentalBadge } from "@/components/ExperimentalBadge";
import {
  expandGroupGenerator,
  NewChecklistTemplate,
  SERVICE_TYPE_LABELS,
  type ChecklistTemplate,
  type GroupGeneratorInput,
  type GroupLayout,
  QUADRANTES,
  type QuestionKind,
} from "@inspev/schema";
import { createChecklist, getChecklist, getChecklistUsage, updateChecklist } from "@/lib/api";
import { ConfirmModal } from "@/components/ui/modal";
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
import { Portal } from "@/components/ui/portal";
import { cn } from "@/lib/utils";

interface QuestionDraft {
  key: string;
  /** Server id of an existing question — sent back so the edit keeps it stable. */
  id?: string;
  kind: QuestionKind;
  text: string;
  itemCode: string;
  photoSlots: string[];
  groupKey: string;
  rowLabel: string;
  columnLabel: string;
  /** How the group is drawn; null = table. Kept so an edit doesn't reset it. */
  groupLayout: GroupLayout | null;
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
  id?: string;
  name: string;
  questions: QuestionDraft[];
}

const emptyQuestion = (): QuestionDraft => ({
  key: crypto.randomUUID(),
  kind: "conformidade",
  text: "",
  itemCode: "",
  photoSlots: [],
  groupKey: "",
  rowLabel: "",
  columnLabel: "",
  groupLayout: null,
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
  id?: string;
  kind: QuestionKind;
  text: string;
  itemCode?: string | null;
  photoSlots: string[];
  groupKey: string | null;
  rowLabel: string | null;
  columnLabel: string | null;
  groupLayout?: GroupLayout | null;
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
    ...(q.id ? { id: q.id } : {}),
    kind: q.kind,
    text: q.text,
    itemCode: q.itemCode ?? "",
    photoSlots: q.photoSlots,
    groupKey: q.groupKey ?? "",
    rowLabel: q.rowLabel ?? "",
    columnLabel: q.columnLabel ?? "",
    groupLayout: q.groupLayout ?? null,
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

function stagesFromTemplate(tmpl: ChecklistTemplate, labels: { stage1: string; otherQuestions: string }): StageDraft[] {
  const stages = [...tmpl.stages].sort((a, b) => a.position - b.position);
  const drafts: StageDraft[] = stages.map((s) => ({
    key: crypto.randomUUID(),
    id: s.id,
    name: s.name,
    questions: tmpl.questions.filter((q) => q.stageId === s.id).map(questionLikeToDraft),
  }));
  const orphans = tmpl.questions.filter((q) => !stages.some((s) => s.id === q.stageId));
  if (orphans.length > 0) {
    drafts.push({
      key: crypto.randomUUID(),
      name: drafts.length === 0 ? labels.stage1 : labels.otherQuestions,
      questions: orphans.map(questionLikeToDraft),
    });
  }
  return drafts.length > 0 ? drafts : [emptyStage(labels.stage1)];
}

function parseLimit(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function draftToNewQuestion(q: QuestionDraft) {
  const base = {
    ...(q.id ? { id: q.id } : {}),
    text: q.text.trim(),
    itemCode: q.itemCode.trim() || null,
    photoSlots: q.photoSlots,
    groupKey: q.groupKey.trim() || null,
    rowLabel: q.rowLabel.trim() || null,
    columnLabel: q.columnLabel.trim() || null,
    groupLayout: q.groupKey.trim() ? q.groupLayout : null,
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

const KIND_ICON: Record<QuestionKind, typeof Ruler> = {
  conformidade: ListChecks,
  numerico: Ruler,
  texto_livre: Type,
};

function useKindLabels(): Record<QuestionKind, string> {
  const { t } = useTranslation();
  return {
    conformidade: t("checklists.approvedFailed"),
    numerico: t("checklistEditor.numericOnly"),
    texto_livre: t("checklists.freeText"),
  };
}

export function ChecklistEditorPage({ mode }: { mode: "create" | "edit" }) {
  const { t } = useTranslation();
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
  const [stages, setStages] = useState<StageDraft[]>([emptyStage(t("checklistEditor.defaultStage1"))]);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [pendingSave, setPendingSave] = useState<{ data: NewChecklistTemplate; ordens: { id: string; numero: number }[] } | null>(null);
  const [groupModalStage, setGroupModalStage] = useState<number | null>(null);
  const { errors, validate, reset } = useFieldErrors();

  useEffect(() => {
    const tmpl = loaded.data;
    if (!tmpl) return;
    setName(tmpl.name);
    setDescription(tmpl.description ?? "");
    setSourceForm(tmpl.sourceForm ?? "");
    setServiceType(tmpl.serviceType ?? "");
    setIsActive(tmpl.isActive);
    setStages(stagesFromTemplate(tmpl, { stage1: t("checklistEditor.defaultStage1"), otherQuestions: t("checklistEditor.otherQuestions") }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    mutate((s) => [...s, emptyStage(t("checklistEditor.defaultStageN", { n: s.length + 1 }))]);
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
        ...(s.id ? { id: s.id } : {}),
        name: s.name.trim(),
        questions: s.questions.map(draftToNewQuestion),
      })),
    });
    if (!data) return;

    if (mode === "edit" && id) {
      // Orders not inspected yet pick up this edit on the inspector's phone —
      // say so (and which ones) before saving.
      const usage = await getChecklistUsage(id).catch(() => null);
      if (usage && usage.ordens.length > 0) {
        setPendingSave({ data, ordens: usage.ordens });
        return;
      }
    }
    await save(data);
  }

  async function save(data: NewChecklistTemplate) {
    setPendingSave(null);
    setSaving(true);
    try {
      if (mode === "edit" && id) {
        await updateChecklist(id, data);
      } else {
        await createChecklist(data);
      }
      navigate("/checklists");
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t("checklistEditor.saveError"));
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
        <p className="text-sm text-destructive">{t("checklistEditor.loadError", { message: loaded.error.message })}</p>
        <Button variant="outline" onClick={() => navigate("/checklists")}>
          <ArrowLeft />
          {t("common.back")}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="animate-in space-y-8 pb-24">
      <ConfirmModal
        open={!!pendingSave}
        title={t("checklistEditor.inUseTitle")}
        description={t("checklistEditor.inUseBody", {
          count: pendingSave?.ordens.length ?? 0,
          list: (pendingSave?.ordens ?? [])
            .slice(0, 8)
            .map((o) => String(o.numero).padStart(6, "0"))
            .join(", ") + ((pendingSave?.ordens.length ?? 0) > 8 ? "…" : ""),
        })}
        confirmLabel={t("checklistEditor.inUseConfirm")}
        loading={saving}
        onConfirm={() => pendingSave && void save(pendingSave.data)}
        onCancel={() => setPendingSave(null)}
      />
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="icon" aria-label={t("common.back")} onClick={() => navigate("/checklists")}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{mode === "edit" ? t("inspectors.editor.editLabel") : t("inspectors.editor.newLabel")}</p>
          <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{name.trim() || t("checklistEditor.untitled")}</h1>
        </div>
        {mode === "edit" && id && (
          <PdfLinkButton
            fetchUrl={() => fetchChecklistPdfBlobUrl(id)}
            title={t("checklists.previewPdfHint")}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold hover:bg-accent"
          >
            <FileText className="size-4" />
            {t("checklists.previewPdf")}
          </PdfLinkButton>
        )}
      </div>

      <Card className="space-y-5 p-6">
        <div className="space-y-2">
          <Label htmlFor="name">{t("checklistEditor.nameLabel")}</Label>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!errors.name}
            placeholder={t("checklistEditor.namePlaceholder")}
            maxLength={200}
            autoFocus={mode === "create"}
          />
          <FieldError>{errors.name}</FieldError>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="serviceType">{t("checklists.serviceType")}</Label>
            <Select id="serviceType" value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
              <option value="">{t("checklistEditor.genericServiceType")}</option>
              {Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="sourceForm">{t("checklistEditor.originFormLabel")}</Label>
            <Input
              id="sourceForm"
              value={sourceForm}
              onChange={(e) => setSourceForm(e.target.value)}
              placeholder={t("checklistEditor.originFormPlaceholder")}
              maxLength={120}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("checklistEditor.autoSuggestHint")}
        </p>
        <div className="space-y-2">
          <Label htmlFor="description">{t("checklists.description")}</Label>
          <Textarea
            id="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("checklistEditor.descriptionPlaceholder")}
            maxLength={2000}
          />
        </div>
        <div className="flex items-center justify-between rounded-lg bg-muted/50 px-4 py-3">
          <div>
            <Label htmlFor="active">{t("checklists.active")}</Label>
            <p className="text-sm text-muted-foreground">{t("checklistEditor.activeHint")}</p>
          </div>
          <Switch id="active" checked={isActive} onCheckedChange={setIsActive} aria-label={t("checklists.active")} />
        </div>
      </Card>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{t("checklists.stages")}</h2>
            <p className="text-sm text-muted-foreground">
              {t("checklistEditor.stageCount", { count: stages.length })} · {t("checklists.questionCount", { count: questionCount })}. {t("checklistEditor.operatorHint")}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={addStage}>
            <Layers />
            {t("checklists.addStage")}
          </Button>
        </div>

        <FieldError>{errors.stages}</FieldError>

        {stages.map((stage, si) => (
          <Card key={stage.key} className="space-y-4 p-4 sm:p-5">
            <div className="flex items-start gap-2.5 sm:gap-3">
              <div className="mt-1.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-sm font-semibold text-primary">
                {si + 1}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <Input
                  value={stage.name}
                  onChange={(e) => updateStageName(si, e.target.value)}
                  aria-invalid={!!errors[`stages.${si}.name`]}
                  placeholder={t("checklistEditor.stageNamePlaceholder")}
                  maxLength={200}
                  className="font-medium"
                />
                <FieldError>{errors[`stages.${si}.name`]}</FieldError>
              </div>
              <div className="flex shrink-0 gap-0.5">
                <Button type="button" variant="ghost" size="icon" aria-label={t("checklistEditor.moveStageUp")} disabled={si === 0} onClick={() => moveStage(si, -1)}>
                  <ArrowUp />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={t("checklistEditor.moveStageDown")} disabled={si === stages.length - 1} onClick={() => moveStage(si, 1)}>
                  <ArrowDown />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t("checklistEditor.removeStage")}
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
                  {t("checklists.addQuestion")}
                </Button>
                <Button type="button" variant="ghost" size="sm" className="text-primary" onClick={() => setGroupModalStage(si)}>
                  <Table2 />
                  {t("checklistEditor.generateTable")}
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
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:flex-nowrap sm:gap-4 sm:px-5">
          <p className="text-sm text-destructive">{submitError}</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" variant="ghost" onClick={() => navigate("/checklists")}>{t("common.cancel")}</Button>
            <Button type="submit" disabled={saving}>{saving ? t("common.saving") : mode === "edit" ? t("common.saveChanges") : t("checklistEditor.createChecklist")}</Button>
          </div>
        </div>
      </div>
    </form>
  );
}

function PhotoSlotsEditor({ slots, onChange }: { slots: string[]; onChange: (slots: string[]) => void }) {
  const { t } = useTranslation();
  const quickPhotoPresets = t("checklistEditor.photoPresets", { returnObjects: true }) as string[];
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
      onChange([quickPhotoPresets[0]!]);
    }
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-border/80 bg-muted/20 p-3.5 transition-colors">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Camera className={cn("size-4", isRequired ? "text-amber-400" : "text-muted-foreground")} />
          <Label className="text-xs font-semibold cursor-pointer text-foreground" onClick={toggleRequirePhoto}>
            {t("checklistEditor.requirePhoto")}
          </Label>
          <ExperimentalBadge size="xs" />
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
          {isRequired ? t("checklistEditor.photoRequiredBadge") : t("checklistEditor.photoOptionalBadge")}
        </button>
      </div>

      {/* Preset quick buttons */}
      <div className="space-y-1.5">
        <p className="text-[11px] text-muted-foreground font-medium">{t("checklistEditor.quickPhotoSuggestions")}</p>
        <div className="flex flex-wrap gap-1.5">
          {quickPhotoPresets.map((p) => {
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
                aria-label={t("checklistEditor.removePhotoSlot", { slot: s })}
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
          placeholder={t("checklistEditor.customPhotoPlaceholder")}
          maxLength={80}
          className="h-8 text-xs bg-card"
        />
        <Button type="button" variant="outline" size="sm" onClick={() => add()} className="h-8 text-xs font-semibold shrink-0">
          {t("checklistEditor.addPhotoButton")}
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
  const { t } = useTranslation();
  const kindLabels = useKindLabels();
  const [tableOpen, setTableOpen] = useState(Boolean(q.groupKey));
  const prefix = `stages.${si}.questions.${qi}`;

  return (
    <div className="flex items-start gap-2.5 sm:gap-3">
      <input
        value={q.itemCode}
        onChange={(e) => onChange({ itemCode: e.target.value })}
        placeholder={String(qi + 1).padStart(2, "0")}
        maxLength={20}
        title={t("checklistEditor.itemCodeHint")}
        aria-label={t("checklistEditor.itemCodeHint")}
        className="mt-1.5 h-7 w-16 shrink-0 rounded-md border border-border bg-secondary px-1.5 text-center font-mono text-xs font-semibold text-secondary-foreground placeholder:text-muted-foreground/70 focus:border-primary focus:outline-none"
      />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="space-y-1.5">
          <Input
            value={q.text}
            onChange={(e) => onChange({ text: e.target.value })}
            aria-invalid={!!errors[`${prefix}.text`]}
            placeholder={q.kind === "numerico" ? t("checklistEditor.questionTextPlaceholderNumeric") : t("checklistEditor.questionTextPlaceholderOther")}
            maxLength={500}
          />
          <FieldError>{errors[`${prefix}.text`]}</FieldError>
        </div>

        <div className="flex flex-wrap rounded-lg border border-border p-0.5 gap-0.5">
          {(Object.keys(KIND_ICON) as QuestionKind[]).map((k) => {
            const Icon = KIND_ICON[k];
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
                {kindLabels[k]}
                {k === "texto_livre" && (
                  <ExperimentalBadge size="xs" variant="pill" className="ml-1" />
                )}
              </button>
            );
          })}
        </div>

        {q.kind === "texto_livre" && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 text-xs">
            <FlaskConical className="mt-0.5 size-4 shrink-0 text-amber-400" />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground">
                  {t("checklistEditor.freeTextBannerTitle")}
                </span>
                <ExperimentalBadge size="xs" />
              </div>
              <p className="text-muted-foreground leading-relaxed">
                {t("checklistEditor.freeTextBannerDesc")}
              </p>
            </div>
          </div>
        )}

        {q.kind === "numerico" && (
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="space-y-1">
              <Label className="text-xs">{t("checklists.unit")}</Label>
              <Input value={q.unit} onChange={(e) => onChange({ unit: e.target.value })} placeholder="mm" maxLength={20} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklistEditor.decimalsLabel")}</Label>
              <Input type="number" min={0} max={6} value={q.decimals} onChange={(e) => onChange({ decimals: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklists.min")}</Label>
              <Input value={q.min} onChange={(e) => onChange({ min: e.target.value })} aria-invalid={!!errors[`${prefix}.min`]} placeholder="—" inputMode="decimal" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklists.max")}</Label>
              <Input value={q.max} onChange={(e) => onChange({ max: e.target.value })} placeholder="—" inputMode="decimal" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklistEditor.codeLabel")}</Label>
              <Input value={q.code} onChange={(e) => onChange({ code: e.target.value })} placeholder="sulco.eixo1.esq" maxLength={80} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklistEditor.instrumentLabel")}</Label>
              <Input value={q.instrumentCode} onChange={(e) => onChange({ instrumentCode: e.target.value })} placeholder="PI039" maxLength={40} />
            </div>
            <p className="col-span-2 text-xs text-muted-foreground sm:col-span-3 lg:col-span-6">
              {t("checklistEditor.limitsHint")}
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
          {t("checklistEditor.partOfTable")}
        </button>
        {tableOpen && (
          <div className="grid grid-cols-1 gap-2 rounded-lg bg-muted/30 p-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label className="text-xs">{t("checklistEditor.groupKeyLabel")}</Label>
              <Input value={q.groupKey} onChange={(e) => onChange({ groupKey: e.target.value })} placeholder="pneu.sulco" maxLength={80} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklistEditor.rowLabel")}</Label>
              <Input value={q.rowLabel} onChange={(e) => onChange({ rowLabel: e.target.value })} placeholder="Eixo 1" maxLength={60} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklistEditor.columnLabel")}</Label>
              <Input value={q.columnLabel} onChange={(e) => onChange({ columnLabel: e.target.value })} placeholder="Esquerdo" maxLength={60} />
            </div>
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-0.5">
        <Button type="button" variant="ghost" size="icon" aria-label={t("checklistEditor.moveQuestionUp")} disabled={isFirst} onClick={() => onMove(-1)}>
          <ArrowUp />
        </Button>
        <Button type="button" variant="ghost" size="icon" aria-label={t("checklistEditor.moveQuestionDown")} disabled={isLast} onClick={() => onMove(1)}>
          <ArrowDown />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t("checklistEditor.removeQuestion")}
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
  const [layout, setLayout] = useState<GroupLayout>("tabela");
  const [error, setError] = useState<string | null>(null);
  const { t } = useTranslation();
  const kindLabels = useKindLabels();

  function splitList(s: string): string[] {
    return s.split(",").map((x) => x.trim()).filter(Boolean);
  }

  function handleGenerate() {
    const rows = splitList(rowLabels);
    const cols = splitList(columnLabels);
    if (!groupKey.trim() || rows.length === 0 || cols.length === 0 || !textTemplate.trim()) {
      setError(t("checklistEditor.groupModal.missingFields"));
      return;
    }
    const input: GroupGeneratorInput = {
      groupKey: groupKey.trim(),
      rowLabels: rows,
      columnLabels: cols,
      textTemplate: textTemplate.trim(),
      kind,
      layout,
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
    <Portal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150" role="dialog" aria-modal="true" onClick={onClose}>
      <Card className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto border-border/80 bg-card p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 className="text-lg font-semibold">{t("checklistEditor.groupModal.title")}</h2>
          <p className="text-sm text-muted-foreground">{t("checklistEditor.groupModal.subtitle")}</p>
        </div>

        <div className="space-y-2">
          <Label>{t("checklistEditor.groupKeyLabel")}</Label>
          <Input value={groupKey} onChange={(e) => setGroupKey(e.target.value)} placeholder="pneu.sulco" maxLength={80} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label>{t("checklistEditor.groupModal.rowsLabel")}</Label>
            <Input value={rowLabels} onChange={(e) => setRowLabels(e.target.value)} placeholder="Eixo 1, Eixo 2" />
          </div>
          <div className="space-y-2">
            <Label>{t("checklistEditor.groupModal.colsLabel")}</Label>
            <Input value={columnLabels} onChange={(e) => setColumnLabels(e.target.value)} placeholder="Esquerdo, Direito" />
          </div>
        </div>
        <div className="space-y-2">
          <Label>{t("checklistEditor.groupModal.itemTextLabel")}</Label>
          <Input value={textTemplate} onChange={(e) => setTextTemplate(e.target.value)} placeholder="Sulco — {row} {col}" />
          <p className="text-xs text-muted-foreground">{t("checklistEditor.groupModal.itemTextHint", { row: "{row}", col: "{col}" })}</p>
        </div>

        <div className="space-y-2">
          <Label>{t("quadrants.layout")}</Label>
          <div className="flex flex-wrap rounded-lg border border-border p-0.5 gap-0.5">
            {(["tabela", "quadrantes"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  setLayout(l);
                  if (l === "quadrantes") {
                    // a circle per row, one reading per quadrant
                    setKind("numerico");
                    setColumnLabels(QUADRANTES.join(", "));
                    setRowLabels("Dianteira, Traseira");
                    setTextTemplate("Espessura — {row} ({col})");
                    setCodeTemplate("espessura.{row}.{col}");
                    setMin("");
                  }
                }}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  layout === l ? "bg-primary/12 text-primary" : "text-muted-foreground hover:bg-accent",
                )}
              >
                {t(`quadrants.${l}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap rounded-lg border border-border p-0.5 gap-0.5">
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
              {kindLabels[k]}
            </button>
          ))}
        </div>

        {kind === "numerico" && (
          <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 p-3 sm:grid-cols-5">
            <div className="space-y-1">
              <Label className="text-xs">{t("checklists.unit")}</Label>
              <Input value={unit} onChange={(e) => setUnit(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklistEditor.decimalsLabel")}</Label>
              <Input type="number" value={decimals} onChange={(e) => setDecimals(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklists.min")}</Label>
              <Input value={min} onChange={(e) => setMin(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{t("checklists.max")}</Label>
              <Input value={max} onChange={(e) => setMax(e.target.value)} />
            </div>
            <div className="col-span-2 space-y-1 sm:col-span-1">
              <Label className="text-xs">{t("checklistEditor.groupModal.unitModelLabel")}</Label>
              <Input value={codeTemplate} onChange={(e) => setCodeTemplate(e.target.value)} placeholder="pneu.sulco.{row}.{col}" />
            </div>
          </div>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="button" onClick={handleGenerate}>{t("checklistEditor.groupModal.generate")}</Button>
        </div>
      </Card>
    </div>
    </Portal>
  );
}
