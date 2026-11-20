import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Camera, Check, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import {
  deriveNumericVerdict,
  formatLimitRange,
  type AnswerValue,
  type ChecklistTemplate,
  type NewAnswer,
  type OrdemServico,
  type Question,
} from "@inspev/schema";
import { getOrdem, getChecklist, submitResponse, uploadAnswerPhoto } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type AnswerDraft = {
  value?: AnswerValue;
  numberText?: string;
  textValue?: string;
  note: string;
  photos: Record<number, string>; // slot index -> uploaded photoPath
};

type StageGroup = { id: string | null; name: string; questions: Question[] };

function groupStages(template: ChecklistTemplate, otherStageLabel: string): StageGroup[] {
  if (!template.stages || template.stages.length === 0) {
    return [{ id: null, name: template.name, questions: template.questions }];
  }
  const ordered = [...template.stages].sort((a, b) => a.position - b.position);
  const groups: StageGroup[] = ordered.map((s) => ({
    id: s.id,
    name: s.name,
    questions: template.questions.filter((q) => q.stageId === s.id),
  }));
  const orphans = template.questions.filter((q) => !ordered.some((s) => s.id === q.stageId));
  if (orphans.length > 0) groups.push({ id: null, name: otherStageLabel, questions: orphans });
  return groups.filter((g) => g.questions.length > 0);
}

/** Pivot a stage's groupKey'd questions into tables; leave the rest flat. */
function splitGroups(questions: Question[]) {
  const flat: Question[] = [];
  const grouped = new Map<string, Question[]>();
  for (const q of questions) {
    if (q.groupKey) {
      const list = grouped.get(q.groupKey) ?? [];
      list.push(q);
      grouped.set(q.groupKey, list);
    } else {
      flat.push(q);
    }
  }
  const groups = [...grouped.entries()].map(([key, qs]) => ({
    key,
    rows: [...new Set(qs.map((q) => q.rowLabel ?? ""))],
    cols: [...new Set(qs.map((q) => q.columnLabel ?? ""))],
    cellFor: (row: string, col: string) => qs.find((q) => (q.rowLabel ?? "") === row && (q.columnLabel ?? "") === col),
  }));
  return { flat, groups };
}

function parseNum(t?: string): number | null {
  if (t == null || t.trim() === "") return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const ANSWER_ORDER: AnswerValue[] = ["conforme", "atencao", "nao_conforme", "nao_se_aplica"];
const ANSWER_LABEL_KEY: Record<AnswerValue, string> = {
  conforme: "laudo.conforming",
  atencao: "laudo.attention",
  nao_conforme: "laudo.nonConforming",
  nao_se_aplica: "laudo.notApplicable",
};
const VERDICT_CLASS: Record<AnswerValue, string> = {
  conforme: "text-conforme border-conforme",
  atencao: "text-atencao border-atencao",
  nao_conforme: "text-nao-conforme border-nao-conforme",
  nao_se_aplica: "text-nao-se-aplica border-nao-se-aplica",
};
const VERDICT_BG: Record<AnswerValue, string> = {
  conforme: "bg-conforme text-white border-conforme",
  atencao: "bg-atencao text-white border-atencao",
  nao_conforme: "bg-nao-conforme text-white border-nao-conforme",
  nao_se_aplica: "bg-nao-se-aplica text-white border-nao-se-aplica",
};

function isAnswered(q: Question, a: AnswerDraft | undefined): boolean {
  if (!a) return false;
  if (q.kind === "texto_livre") return Boolean(a.textValue?.trim());
  return Boolean(a.value);
}

function missingPhotoCount(q: Question, a: AnswerDraft | undefined): number {
  if (!q.photoSlots.length) return 0;
  if (a?.value === "nao_se_aplica") return 0;
  const have = a ? Object.keys(a.photos).length : 0;
  return Math.max(0, q.photoSlots.length - have);
}

export function InspectorFillPage() {
  const { t } = useTranslation();
  const { osId = "" } = useParams();
  const navigate = useNavigate();

  const [os, setOs] = useState<OrdemServico | null>(null);
  const [template, setTemplate] = useState<ChecklistTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [stageIndex, setStageIndex] = useState(0);
  const [view, setView] = useState<"stage" | "done">("stage");
  const [submitting, setSubmitting] = useState(false);
  const startedAt = useRef(new Date());
  const responseId = useRef<string>("");

  // Persist just enough in sessionStorage to survive an accidental reload —
  // this is the online web path (not mobile's full offline durability).
  const storageKey = `inspev-fill-${osId}`;

  useEffect(() => {
    (async () => {
      try {
        const persisted = sessionStorage.getItem(storageKey);
        const saved = persisted ? (JSON.parse(persisted) as { responseId: string; startedAt: string; answers: Record<string, AnswerDraft> }) : null;
        responseId.current = saved?.responseId ?? crypto.randomUUID();
        if (saved) startedAt.current = new Date(saved.startedAt);

        const ordem = await getOrdem(osId);
        if (!ordem.checklistTemplateId) {
          setError(t("inspectorFill.noTemplateError"));
          return;
        }
        const tmpl = await getChecklist(ordem.checklistTemplateId);
        const base: Record<string, AnswerDraft> = Object.fromEntries(
          tmpl.questions.map((q) => [
            q.id,
            q.kind === "conformidade" ? { value: "conforme" as AnswerValue, note: "", photos: {} } : { note: "", photos: {} },
          ]),
        );
        setAnswers(saved ? { ...base, ...saved.answers } : base);
        setOs(ordem);
        setTemplate(tmpl);
      } catch (e) {
        setError(e instanceof Error ? e.message : t("inspectorFill.loadError"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [osId]);

  // Debounced autosave to sessionStorage.
  useEffect(() => {
    if (!template) return;
    const timer = setTimeout(() => {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ responseId: responseId.current, startedAt: startedAt.current.toISOString(), answers }),
      );
    }, 400);
    return () => clearTimeout(timer);
  }, [answers, template, storageKey]);

  const stages = useMemo(() => (template ? groupStages(template, t("inspectorFill.otherStage")) : []), [template, t]);
  const currentStage = stages[stageIndex];

  function update(qid: string, patch: Partial<AnswerDraft>) {
    setAnswers((prev) => ({ ...prev, [qid]: { ...(prev[qid] ?? { note: "", photos: {} }), ...patch } }));
  }

  function updateNumber(q: Question, text: string) {
    if (q.kind !== "numerico") return;
    const n = parseNum(text);
    update(q.id, { numberText: text, value: n == null ? undefined : deriveNumericVerdict(n, q.min, q.max) });
  }

  function toggleNa(q: Question) {
    const a = answers[q.id];
    update(q.id, { value: a?.value === "nao_se_aplica" ? (q.kind === "numerico" ? undefined : "conforme") : "nao_se_aplica" });
  }

  async function handlePhotoChange(q: Question, slot: number, file: File | null) {
    if (!file) return;
    const key = `${q.id}:${slot}`;
    setUploading((u) => new Set(u).add(key));
    try {
      const { photoPath } = await uploadAnswerPhoto(responseId.current, q.id, slot, file);
      setAnswers((prev) => {
        const current = prev[q.id] ?? { note: "", photos: {} };
        return { ...prev, [q.id]: { ...current, photos: { ...current.photos, [slot]: photoPath } } };
      });
    } catch (e) {
      alert(e instanceof Error ? e.message : t("inspectorFill.photoUploadError"));
    } finally {
      setUploading((u) => {
        const next = new Set(u);
        next.delete(key);
        return next;
      });
    }
  }
  const [uploading, setUploading] = useState<Set<string>>(new Set());

  function stageIncomplete(stage: StageGroup): number {
    return stage.questions.filter((q) => !isAnswered(q, answers[q.id]) || missingPhotoCount(q, answers[q.id]) > 0).length;
  }

  async function handleFinish() {
    if (!template || !os) return;
    const incompleteStage = stages.findIndex((s) => stageIncomplete(s) > 0);
    if (incompleteStage >= 0) {
      setStageIndex(incompleteStage);
      alert(t("inspectorFill.completeStageFirst", { stage: stages[incompleteStage]!.name }));
      return;
    }
    setSubmitting(true);
    try {
      const answerPayload: NewAnswer[] = template.questions.map((q) => {
        const a = answers[q.id] ?? { note: "", photos: {} };
        return {
          questionId: q.id,
          value: q.kind === "texto_livre" ? null : (a.value ?? null),
          numberValue: q.kind === "numerico" && a.value !== "nao_se_aplica" ? parseNum(a.numberText) : null,
          textValue: q.kind === "texto_livre" ? a.textValue?.trim() || null : null,
          note: a.note.trim() || null,
          photos: Object.entries(a.photos).map(([slot, photoPath]) => ({
            slot: q.photoSlots[Number(slot)] ?? `foto-${slot}`,
            photoPath,
          })),
        };
      });
      await submitResponse({
        id: responseId.current,
        templateId: template.id,
        ordemServicoId: os.id,
        templateVersion: template.version,
        vehiclePlate: os.veiculoPlaca ?? null,
        vehicleChassis: os.veiculoChassi ?? null,
        startedAt: startedAt.current,
        completedAt: new Date(),
        answers: answerPayload,
      });
      sessionStorage.removeItem(storageKey);
      setView("done");
      setTimeout(() => navigate("/minhas-os"), 1800);
    } catch (e) {
      setSubmitting(false);
      alert(e instanceof Error ? e.message : t("inspectorFill.submitError"));
    }
  }

  if (error) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <Button variant="outline" onClick={() => navigate("/minhas-os")}>{t("common.back")}</Button>
      </div>
    );
  }
  if (!template || !os || !currentStage) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (view === "done") {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center gap-4 text-center animate-in">
        <div className="flex size-20 items-center justify-center rounded-full bg-conforme/15 text-conforme">
          <Check className="size-10" />
        </div>
        <h1 className="font-display text-2xl font-semibold">{t("inspectorFill.submittedTitle")}</h1>
        <p className="text-sm text-muted-foreground">{t("inspectorFill.submittedSubtitle")}</p>
      </div>
    );
  }

  const { flat, groups } = splitGroups(currentStage.questions);
  const isLastStage = stageIndex === stages.length - 1;

  return (
    <div className="animate-in space-y-6 pb-28">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("inspectorFill.stageProgress", { current: stageIndex + 1, total: stages.length })}
        </p>
        <h1 className="font-display text-xl font-semibold">{currentStage.name}</h1>
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary transition-all" style={{ width: `${((stageIndex + 1) / stages.length) * 100}%` }} />
        </div>
        <p className="mt-2 font-mono text-lg font-bold">{os.veiculoPlaca ?? os.veiculoChassi}</p>
      </div>

      <div className="space-y-4">
        {flat.map((q) => (
          <QuestionCard
            key={q.id}
            q={q}
            a={answers[q.id]}
            uploading={uploading}
            onChange={(patch) => update(q.id, patch)}
            onNumberChange={(t) => updateNumber(q, t)}
            onToggleNa={() => toggleNa(q)}
            onPhoto={(slot, file) => void handlePhotoChange(q, slot, file)}
          />
        ))}

        {groups.map((g) => (
          <Card key={g.key} className="space-y-3 p-4">
            <p className="text-sm font-semibold">{g.key}</p>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="p-1 text-left text-xs text-muted-foreground"></th>
                    {g.cols.map((col) => <th key={col} className="p-1 text-left text-xs text-muted-foreground">{col}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((row) => (
                    <tr key={row}>
                      <td className="p-1 font-medium">{row}</td>
                      {g.cols.map((col) => {
                        const q = g.cellFor(row, col);
                        if (!q) return <td key={col} />;
                        const a = answers[q.id];
                        return (
                          <td key={col} className="p-1">
                            {q.kind === "numerico" ? (
                              <div className="flex items-center gap-1">
                                <input
                                  value={a?.numberText ?? ""}
                                  onChange={(e) => updateNumber(q, e.target.value)}
                                  inputMode="decimal"
                                  placeholder="0"
                                  className={cn(
                                    "h-9 w-16 rounded-md border bg-card px-2 text-sm",
                                    a?.value ? VERDICT_CLASS[a.value] : "border-input",
                                  )}
                                />
                                <span className="text-xs text-muted-foreground">{q.unit}</span>
                              </div>
                            ) : (
                              <select
                                value={a?.value ?? ""}
                                onChange={(e) => update(q.id, { value: e.target.value as AnswerValue })}
                                className={cn("h-9 rounded-md border bg-card px-1 text-xs", a?.value ? VERDICT_CLASS[a.value] : "border-input")}
                              >
                                <option value="">—</option>
                                {ANSWER_ORDER.map((v) => <option key={v} value={v}>{t(ANSWER_LABEL_KEY[v])}</option>)}
                              </select>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        ))}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/90 px-5 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-xl items-center gap-2">
          <Button variant="outline" size="lg" className="flex-1" disabled={stageIndex === 0} onClick={() => setStageIndex((i) => i - 1)}>
            <ChevronLeft />
            {t("inspectorFill.previous")}
          </Button>
          {isLastStage ? (
            <Button size="lg" className="flex-1" disabled={submitting} onClick={handleFinish}>
              {submitting ? t("inspectorFill.submitting") : t("inspectorFill.finish")}
            </Button>
          ) : (
            <Button size="lg" className="flex-1" onClick={() => setStageIndex((i) => i + 1)}>
              {t("inspectorFill.nextStage")}
              <ChevronRight />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function QuestionCard({
  q,
  a,
  uploading,
  onChange,
  onNumberChange,
  onToggleNa,
  onPhoto,
}: {
  q: Question;
  a: AnswerDraft | undefined;
  uploading: Set<string>;
  onChange: (patch: Partial<AnswerDraft>) => void;
  onNumberChange: (text: string) => void;
  onToggleNa: () => void;
  onPhoto: (slot: number, file: File | null) => void;
}) {
  const { t } = useTranslation();
  const [noteOpen, setNoteOpen] = useState(Boolean(a?.note));
  const missing = missingPhotoCount(q, a);

  return (
    <Card className="space-y-3 p-4">
      <p className="text-base font-medium">{q.text}</p>

      {q.kind === "conformidade" && (
        <div className="grid grid-cols-2 gap-2">
          {ANSWER_ORDER.map((v) => {
            const selected = a?.value === v;
            return (
              <button
                key={v}
                type="button"
                onClick={() => onChange({ value: v })}
                className={cn(
                  "rounded-lg border-2 py-3 text-sm font-semibold transition-all",
                  selected ? VERDICT_BG[v] : cn("bg-card", VERDICT_CLASS[v]),
                )}
              >
                {t(ANSWER_LABEL_KEY[v])}
              </button>
            );
          })}
        </div>
      )}

      {q.kind === "numerico" && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <input
              value={a?.numberText ?? ""}
              onChange={(e) => onNumberChange(e.target.value)}
              disabled={a?.value === "nao_se_aplica"}
              inputMode="decimal"
              placeholder="0"
              className="h-12 flex-1 rounded-lg border border-input bg-card px-3 text-lg font-semibold disabled:opacity-40"
            />
            <span className="text-sm font-medium text-muted-foreground">{q.unit}</span>
            <button
              type="button"
              onClick={onToggleNa}
              className={cn(
                "rounded-lg border px-3 py-3 text-xs font-bold",
                a?.value === "nao_se_aplica" ? VERDICT_BG.nao_se_aplica : cn("bg-card", VERDICT_CLASS.nao_se_aplica),
              )}
            >
              N/A
            </button>
          </div>
          <div className="flex items-center justify-between text-xs">
            {formatLimitRange(q.min, q.max, q.unit) && <span className="text-muted-foreground">{t("response.range", { range: formatLimitRange(q.min, q.max, q.unit) })}</span>}
            {a?.value && a.value !== "nao_se_aplica" && <span className={cn("font-bold", VERDICT_CLASS[a.value].split(" ")[0])}>{t(ANSWER_LABEL_KEY[a.value])}</span>}
          </div>
        </div>
      )}

      {q.kind === "texto_livre" && (
        <Textarea value={a?.textValue ?? ""} onChange={(e) => onChange({ textValue: e.target.value })} placeholder={t("inspectorFill.freeTextPlaceholder")} rows={3} />
      )}

      {q.photoSlots.length > 0 && (
        <div className="space-y-1.5">
          {missing > 0 && <p className="text-xs font-medium text-destructive">{t("inspectorFill.missingPhotos", { count: missing })}</p>}
          <div className="flex flex-wrap gap-2">
            {q.photoSlots.map((label, i) => {
              const path = a?.photos[i];
              const key = `${q.id}:${i}`;
              return (
                <label key={i} className="flex flex-col items-center gap-1">
                  <div className="relative flex size-16 items-center justify-center overflow-hidden rounded-lg border border-dashed border-border bg-muted/40">
                    {uploading.has(key) ? (
                      <Loader2 className="size-5 animate-spin text-muted-foreground" />
                    ) : path ? (
                      <div className="flex size-full items-center justify-center bg-conforme/15 text-conforme"><Check className="size-5" /></div>
                    ) : (
                      <Camera className="size-5 text-muted-foreground" />
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="absolute inset-0 cursor-pointer opacity-0"
                      onChange={(e) => onPhoto(i, e.target.files?.[0] ?? null)}
                    />
                  </div>
                  <span className="max-w-16 truncate text-[10px] text-muted-foreground">{label}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      <button type="button" onClick={() => setNoteOpen((v) => !v)} className="text-xs font-medium text-muted-foreground hover:text-foreground">
        {t("inspectorFill.addNote")}
      </button>
      {noteOpen && <Textarea value={a?.note ?? ""} onChange={(e) => onChange({ note: e.target.value })} placeholder={t("inspectorFill.notePlaceholder")} rows={2} />}
    </Card>
  );
}
