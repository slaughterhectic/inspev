import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import * as Collapsible from "@radix-ui/react-collapsible";
import { Camera, Check, CheckCheck, ChevronLeft, ChevronRight, Loader2, MessageSquare, AlertTriangle, Thermometer } from "lucide-react";
import {
  deriveNumericVerdict,
  formatLimitRange,
  groupLayoutOf,
  minReading,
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
import { Segmented, type SegmentOption } from "@/components/ui/segmented";
import { useToast } from "@/components/ui/toast";
import { Portal } from "@/components/ui/portal";
import { ExperimentalBadge } from "@/components/ExperimentalBadge";
import { QuadrantDiagram } from "@/components/QuadrantDiagram";
import { cn } from "@/lib/utils";

/**
 * Web fill flow for an inspector. Built for speed: each item is one compact row
 * with an A | R | NA segmented control; notes, photos and "atenção" live in a
 * collapsed detail panel that opens automatically when an item is reprovado.
 * Items start unanswered so the per-stage counter is honest, and a single
 * "mark remaining as approved" action clears the (usual) all-OK majority.
 */

type AnswerDraft = {
  value?: AnswerValue;
  numberText?: string;
  textValue?: string;
  note: string;
  photos: Record<number, string>; // slot index -> uploaded photoPath
};

type StageGroup = { id: string | null; name: string; questions: Question[] };

const EMPTY: AnswerDraft = { note: "", photos: {} };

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
    if (q.groupKey) grouped.set(q.groupKey, [...(grouped.get(q.groupKey) ?? []), q]);
    else flat.push(q);
  }
  const groups = [...grouped.entries()].map(([key, qs]) => ({
    key,
    rows: [...new Set(qs.map((q) => q.rowLabel ?? ""))],
    cols: [...new Set(qs.map((q) => q.columnLabel ?? ""))],
    cellFor: (row: string, col: string) => qs.find((q) => (q.rowLabel ?? "") === row && (q.columnLabel ?? "") === col),
    layout: groupLayoutOf(qs),
    cells: qs,
  }));
  return { flat, groups };
}

function parseNum(t?: string): number | null {
  if (t == null || t.trim() === "") return null;
  const n = Number(t.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

const VERDICT_TEXT: Record<AnswerValue, string> = {
  conforme: "text-conforme",
  atencao: "text-atencao",
  nao_conforme: "text-nao-conforme",
  nao_se_aplica: "text-nao-se-aplica",
};
const VERDICT_BORDER: Record<AnswerValue, string> = {
  conforme: "border-conforme/60",
  atencao: "border-atencao/60",
  nao_conforme: "border-nao-conforme/70",
  nao_se_aplica: "border-nao-se-aplica/60",
};
const ROW_ACCENT: Record<AnswerValue, string> = {
  conforme: "before:bg-conforme",
  atencao: "before:bg-atencao",
  nao_conforme: "before:bg-nao-conforme",
  nao_se_aplica: "before:bg-nao-se-aplica",
};

function isAnswered(q: Question, a: AnswerDraft | undefined): boolean {
  if (!a) return false;
  if (q.kind === "texto_livre") return Boolean(a.textValue?.trim());
  return Boolean(a.value);
}

function missingPhotoCount(q: Question, a: AnswerDraft | undefined): number {
  if (!q.photoSlots.length || a?.value === "nao_se_aplica") return 0;
  const have = a ? Object.keys(a.photos).length : 0;
  return Math.max(0, q.photoSlots.length - have);
}

const itemLabel = (q: Question, i: number) => q.itemCode ?? String(i + 1).padStart(2, "0");

export function InspectorFillPage() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const { osId = "" } = useParams();
  const navigate = useNavigate();

  const [os, setOs] = useState<OrdemServico | null>(null);
  const [template, setTemplate] = useState<ChecklistTemplate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerDraft>>({});
  const [stageIndex, setStageIndex] = useState(0);
  const [view, setView] = useState<"stage" | "done">("stage");
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState<Set<string>>(new Set());
  const [ambiente, setAmbiente] = useState<{ temperatura: string; umidade: string }>({ temperatura: "", umidade: "" });
  const [horarios, setHorarios] = useState<Record<string, string>>({});
  const startedAt = useRef(new Date());
  const responseId = useRef<string>("");

  // Persist just enough in sessionStorage to survive an accidental reload —
  // this is the online web path (not mobile's full offline durability).
  const storageKey = `inspev-fill-${osId}`;

  useEffect(() => {
    (async () => {
      try {
        const persisted = sessionStorage.getItem(storageKey);
        const saved = persisted
          ? (JSON.parse(persisted) as { responseId: string; startedAt: string; answers: Record<string, AnswerDraft> })
          : null;
        responseId.current = saved?.responseId ?? crypto.randomUUID();
        const extra = saved as { ambiente?: { temperatura: string; umidade: string }; horarios?: Record<string, string> } | null;
        if (extra?.ambiente) setAmbiente(extra.ambiente);
        if (extra?.horarios) setHorarios(extra.horarios);
        if (saved) startedAt.current = new Date(saved.startedAt);

        const ordem = await getOrdem(osId);
        if (!ordem.checklistTemplateId) {
          setError(t("inspectorFill.noTemplateError"));
          return;
        }
        const tmpl = await getChecklist(ordem.checklistTemplateId);
        setAnswers(saved?.answers ?? {});
        setOs(ordem);
        setTemplate(tmpl);
      } catch (e) {
        setError(e instanceof Error ? e.message : t("inspectorFill.loadError"));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [osId]);

  useEffect(() => {
    if (!template) return;
    const timer = setTimeout(() => {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ responseId: responseId.current, startedAt: startedAt.current.toISOString(), answers, ambiente, horarios }),
      );
    }, 400);
    return () => clearTimeout(timer);
  }, [answers, ambiente, horarios, template, storageKey]);

  // Stage times for the laudo: stamped the first time each stage is opened.
  useEffect(() => {
    if (!template) return;
    const key = `Etapa ${String(stageIndex + 1).padStart(2, "0")}`;
    setHorarios((h) =>
      h[key] ? h : { ...h, [key]: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) },
    );
  }, [stageIndex, template]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [stageIndex]);

  const stages = useMemo(() => (template ? groupStages(template, t("inspectorFill.otherStage")) : []), [template, t]);
  const currentStage = stages[stageIndex];

  function update(qid: string, patch: Partial<AnswerDraft>) {
    setAnswers((prev) => ({ ...prev, [qid]: { ...(prev[qid] ?? EMPTY), ...patch } }));
  }

  function updateNumber(q: Question, text: string) {
    if (q.kind !== "numerico") return;
    const n = parseNum(text);
    update(q.id, { numberText: text, value: n == null ? undefined : deriveNumericVerdict(n, q.min, q.max) });
  }

  function toggleNa(q: Question) {
    const a = answers[q.id];
    if (a?.value === "nao_se_aplica") {
      const n = q.kind === "numerico" ? parseNum(a.numberText) : null;
      update(q.id, { value: q.kind === "numerico" && n != null ? deriveNumericVerdict(n, q.min, q.max) : undefined });
    } else {
      update(q.id, { value: "nao_se_aplica" });
    }
  }

  function markRemainingApproved(stage: StageGroup) {
    setAnswers((prev) => {
      const next = { ...prev };
      for (const q of stage.questions) {
        if (q.kind === "conformidade" && !next[q.id]?.value) next[q.id] = { ...(next[q.id] ?? EMPTY), value: "conforme" };
      }
      return next;
    });
  }

  async function handlePhotoChange(q: Question, slot: number, file: File | null) {
    if (!file) return;
    const key = `${q.id}:${slot}`;
    setUploading((u) => new Set(u).add(key));
    try {
      const { photoPath } = await uploadAnswerPhoto(responseId.current, q.id, slot, file);
      setAnswers((prev) => {
        const current = prev[q.id] ?? EMPTY;
        return { ...prev, [q.id]: { ...current, photos: { ...current.photos, [slot]: photoPath } } };
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : t("inspectorFill.photoUploadError"), "error");
    } finally {
      setUploading((u) => {
        const next = new Set(u);
        next.delete(key);
        return next;
      });
    }
  }

  const stageStats = (stage: StageGroup) => {
    const done = stage.questions.filter((q) => isAnswered(q, answers[q.id]) && missingPhotoCount(q, answers[q.id]) === 0).length;
    const failed = stage.questions.some((q) => answers[q.id]?.value === "nao_conforme");
    return { done, total: stage.questions.length, failed };
  };

  const totals = useMemo(() => {
    const qs = template?.questions ?? [];
    const vals = qs.map((q) => answers[q.id]?.value);
    return {
      answered: qs.filter((q) => isAnswered(q, answers[q.id])).length,
      total: qs.length,
      a: vals.filter((v) => v === "conforme" || v === "atencao").length,
      r: vals.filter((v) => v === "nao_conforme").length,
      na: vals.filter((v) => v === "nao_se_aplica").length,
    };
  }, [template, answers]);

  async function handleFinish() {
    if (!template || !os) return;
    const incompleteStage = stages.findIndex((s) => {
      const st = stageStats(s);
      return st.done < st.total;
    });
    if (incompleteStage >= 0) {
      setStageIndex(incompleteStage);
      toast(t("inspectorFill.completeStageFirst", { stage: stages[incompleteStage]!.name }), "error");
      return;
    }
    setSubmitting(true);
    try {
      const answerPayload: NewAnswer[] = template.questions.map((q) => {
        const a = answers[q.id] ?? EMPTY;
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
        ambiente: { temperatura: parseNum(ambiente.temperatura), umidade: parseNum(ambiente.umidade) },
        horarios,
      });
      sessionStorage.removeItem(storageKey);
      setView("done");
      setTimeout(() => navigate("/minhas-os"), 1800);
    } catch (e) {
      setSubmitting(false);
      toast(e instanceof Error ? e.message : t("inspectorFill.submitError"), "error");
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
  const cur = stageStats(currentStage);
  const unansweredConf = currentStage.questions.filter((q) => q.kind === "conformidade" && !answers[q.id]?.value).length;
  const overallPct = totals.total ? Math.round((totals.answered / totals.total) * 100) : 0;

  return (
    <div className="animate-in space-y-5 pb-28">
      {/* Vehicle + overall progress */}
      <Card className="flex items-center gap-4 p-4">
        <ProgressRing pct={overallPct} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-muted-foreground">{template.sourceForm ?? template.name}</p>
          <p className="font-mono text-lg font-bold tracking-wider">{os.veiculoPlaca ?? os.veiculoChassi}</p>
          <p className="truncate text-xs text-muted-foreground">{os.clienteNome}</p>
        </div>
        <div className="flex shrink-0 gap-1.5 text-xs font-bold">
          <span className="rounded-md bg-conforme/12 px-2 py-1 text-conforme">A {totals.a}</span>
          <span className="rounded-md bg-nao-conforme/12 px-2 py-1 text-nao-conforme">R {totals.r}</span>
          <span className="rounded-md bg-muted px-2 py-1 text-muted-foreground">NA {totals.na}</span>
        </div>
      </Card>

      {/* Ambient conditions (requisitos ambientais) — printed on the laudo */}
      <Card className="flex flex-wrap items-center gap-3 p-3">
        <Thermometer className="size-4 shrink-0 text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground">{t("inspectorFill.ambient")}</span>
        <div className="ml-auto flex flex-wrap gap-2">
          {(["temperatura", "umidade"] as const).map((k) => (
            <div key={k} className="flex h-9 items-center rounded-lg border border-input bg-background pr-2 focus-within:ring-2 focus-within:ring-ring">
              <input
                value={ambiente[k]}
                onChange={(e) => setAmbiente((a) => ({ ...a, [k]: e.target.value }))}
                inputMode="decimal"
                placeholder={k === "temperatura" ? t("inspectorFill.temperature") : t("inspectorFill.humidity")}
                aria-label={k === "temperatura" ? t("inspectorFill.temperature") : t("inspectorFill.humidity")}
                className="h-full w-28 bg-transparent px-2 text-right text-sm font-semibold tabular-nums outline-none"
              />
              <span className="text-xs text-muted-foreground">{k === "temperatura" ? "°C" : "%"}</span>
            </div>
          ))}
        </div>
      </Card>

      {/* Stage navigator */}
      <div className="-mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5">
        <div className="flex gap-1.5 pb-1">
          {stages.map((s, i) => {
            const st = stageStats(s);
            const complete = st.done === st.total;
            return (
              <button
                key={s.id ?? i}
                type="button"
                onClick={() => setStageIndex(i)}
                title={s.name}
                className={cn(
                  "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                  i === stageIndex ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:bg-accent",
                )}
              >
                <span
                  className={cn(
                    "size-2 rounded-full",
                    st.failed ? "bg-nao-conforme" : complete ? "bg-conforme" : st.done > 0 ? "bg-atencao" : "bg-muted-foreground/40",
                  )}
                />
                {String(i + 1).padStart(2, "0")}
              </button>
            );
          })}
        </div>
      </div>

      {/* Stage header */}
      <div className="space-y-2">
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("inspectorFill.stageProgress", { current: stageIndex + 1, total: stages.length })}
            </p>
            <h1 className="font-display text-xl font-semibold leading-tight">{currentStage.name}</h1>
          </div>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-muted-foreground">
            {t("inspectorFill.answeredCount", { done: cur.done, total: cur.total })}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary transition-all" style={{ width: `${(cur.done / Math.max(cur.total, 1)) * 100}%` }} />
        </div>
        {unansweredConf > 0 && (
          <button
            type="button"
            onClick={() => markRemainingApproved(currentStage)}
            className="inline-flex items-center gap-1.5 rounded-md border border-conforme/40 bg-conforme/10 px-3 py-1.5 text-xs font-semibold text-conforme transition-colors hover:bg-conforme/20"
          >
            <CheckCheck className="size-4" />
            {t("inspectorFill.markRemainingApproved", { count: unansweredConf })}
          </button>
        )}
      </div>

      {/* Items */}
      {flat.length > 0 && (
        <Card className="divide-y divide-border overflow-hidden p-0">
          {flat.map((q, i) => (
            <ItemRow
              key={q.id}
              q={q}
              label={itemLabel(q, i)}
              a={answers[q.id]}
              uploading={uploading}
              onChange={(patch) => update(q.id, patch)}
              onNumberChange={(text) => updateNumber(q, text)}
              onToggleNa={() => toggleNa(q)}
              onPhoto={(slot, file) => void handlePhotoChange(q, slot, file)}
            />
          ))}
        </Card>
      )}

      {groups.map((g) => (
        <Card key={g.key} className="space-y-3 p-4">
          <p className="text-sm font-semibold">{g.key}</p>
          {g.layout === "quadrantes" ? (
            <QuadrantDiagram
              rows={g.rows}
              cols={g.cols}
              unit={g.cells.find((q) => q.kind === "numerico")?.unit}
              minLabel={t("quadrants.min")}
              min={minReading(g.cells.map((q) => parseNum(answers[q.id]?.numberText)))}
              cell={(row, col) => {
                const q = g.cellFor(row, col);
                if (!q || q.kind !== "numerico") return null;
                const a = answers[q.id];
                return (
                  <input
                    aria-label={`${row} — ${col}`}
                    value={a?.numberText ?? ""}
                    onChange={(e) => updateNumber(q, e.target.value)}
                    inputMode="decimal"
                    placeholder="—"
                    className={cn(
                      "h-9 w-16 rounded-md border bg-background px-1.5 text-center text-sm font-semibold tabular-nums shadow-sm focus:outline-none focus:ring-2 focus:ring-ring",
                      a?.value ? cn(VERDICT_BORDER[a.value], VERDICT_TEXT[a.value]) : "border-input",
                    )}
                  />
                );
              }}
            />
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr>
                  <th className="p-1.5" />
                  {g.cols.map((col) => (
                    <th key={col} className="p-1.5 text-center text-xs font-semibold text-muted-foreground">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.rows.map((row) => (
                  <tr key={row} className="border-t border-border/60">
                    <td className="whitespace-nowrap p-1.5 text-xs font-semibold">{row}</td>
                    {g.cols.map((col) => {
                      const q = g.cellFor(row, col);
                      if (!q) return <td key={col} />;
                      const a = answers[q.id];
                      return (
                        <td key={col} className="p-1.5 text-center">
                          {q.kind === "numerico" ? (
                            <div className="inline-flex items-center gap-1">
                              <input
                                value={a?.numberText ?? ""}
                                onChange={(e) => updateNumber(q, e.target.value)}
                                inputMode="decimal"
                                placeholder="—"
                                className={cn(
                                  "h-9 w-20 rounded-md border bg-background px-2 text-center text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-ring",
                                  a?.value ? cn(VERDICT_BORDER[a.value], VERDICT_TEXT[a.value]) : "border-input",
                                )}
                              />
                              <span className="text-xs text-muted-foreground">{q.unit}</span>
                            </div>
                          ) : (
                            <ArnSegmented size="sm" value={a?.value} onChange={(v) => update(q.id, { value: v })} />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </Card>
      ))}

      <Portal>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/90 px-5 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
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
      </Portal>
    </div>
  );
}

function ProgressRing({ pct }: { pct: number }) {
  const r = 20;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-14 shrink-0">
      <svg viewBox="0 0 48 48" className="size-14 -rotate-90">
        <circle cx="24" cy="24" r={r} fill="none" strokeWidth="5" className="stroke-accent" />
        <circle
          cx="24"
          cy="24"
          r={r}
          fill="none"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          className="stroke-primary transition-all"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-bold tabular-nums">{pct}%</span>
    </div>
  );
}

function ArnSegmented({
  value,
  onChange,
  size = "md",
}: {
  value: AnswerValue | undefined;
  onChange: (v: AnswerValue) => void;
  size?: "sm" | "md";
}) {
  const { t } = useTranslation();
  const options: SegmentOption<AnswerValue>[] = [
    { value: "conforme", label: "A", title: t("laudo.conforming"), activeClassName: "bg-conforme" },
    { value: "nao_conforme", label: "R", title: t("laudo.nonConforming"), activeClassName: "bg-nao-conforme" },
    { value: "nao_se_aplica", label: "NA", title: t("laudo.notApplicable"), activeClassName: "bg-nao-se-aplica" },
  ];
  // "Atenção" is an A with a flag — it shows as A selected.
  const shown = value === "atencao" ? "conforme" : value;
  return <Segmented size={size} value={shown} onChange={onChange} options={options} aria-label={t("inspectorFill.verdict")} />;
}

function ItemRow({
  q,
  label,
  a,
  uploading,
  onChange,
  onNumberChange,
  onToggleNa,
  onPhoto,
}: {
  q: Question;
  label: string;
  a: AnswerDraft | undefined;
  uploading: Set<string>;
  onChange: (patch: Partial<AnswerDraft>) => void;
  onNumberChange: (text: string) => void;
  onToggleNa: () => void;
  onPhoto: (slot: number, file: File | null) => void;
}) {
  const { t } = useTranslation();
  const missing = missingPhotoCount(q, a);
  const [open, setOpen] = useState(Boolean(a?.note));
  // A reprovado item almost always needs a note/photo — surface the panel.
  useEffect(() => {
    if (a?.value === "nao_conforme") setOpen(true);
  }, [a?.value]);

  const range = q.kind === "numerico" ? formatLimitRange(q.min, q.max, q.unit) : null;
  const hasPhotos = q.photoSlots.length > 0;
  const photoCount = a ? Object.keys(a.photos).length : 0;

  return (
    <Collapsible.Root
      open={open}
      onOpenChange={setOpen}
      className={cn(
        "relative px-4 py-3 before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:content-['']",
        a?.value ? ROW_ACCENT[a.value] : "before:bg-transparent",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="w-14 shrink-0 font-mono text-xs font-semibold text-muted-foreground">{label}</span>
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-sm leading-snug">{q.text}</p>
          {(range || (q.kind === "numerico" && q.instrumentCode)) && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {range && t("response.range", { range })}
              {range && q.kind === "numerico" && q.instrumentCode ? " · " : ""}
              {q.kind === "numerico" && q.instrumentCode ? `EIME ${q.instrumentCode}` : ""}
            </p>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          {q.kind === "conformidade" && <ArnSegmented value={a?.value} onChange={(v) => onChange({ value: v })} />}

          {q.kind === "numerico" && (
            <>
              <div
                className={cn(
                  "flex h-9 items-center rounded-lg border bg-background pr-2 focus-within:ring-2 focus-within:ring-ring",
                  a?.value && a.value !== "nao_se_aplica" ? VERDICT_BORDER[a.value] : "border-input",
                )}
              >
                <input
                  value={a?.numberText ?? ""}
                  onChange={(e) => onNumberChange(e.target.value)}
                  disabled={a?.value === "nao_se_aplica"}
                  inputMode="decimal"
                  placeholder="—"
                  aria-label={q.text}
                  className={cn(
                    "h-full w-20 rounded-lg bg-transparent px-2 text-right text-sm font-semibold tabular-nums outline-none disabled:opacity-40",
                    a?.value && a.value !== "nao_se_aplica" && VERDICT_TEXT[a.value],
                  )}
                />
                <span className="text-xs text-muted-foreground">{q.unit}</span>
              </div>
              <button
                type="button"
                onClick={onToggleNa}
                className={cn(
                  "h-9 rounded-lg border px-2.5 text-xs font-bold transition-colors",
                  a?.value === "nao_se_aplica" ? "border-nao-se-aplica bg-nao-se-aplica text-white" : "border-border text-muted-foreground hover:bg-accent",
                )}
              >
                NA
              </button>
            </>
          )}

          <Collapsible.Trigger asChild>
            <button
              type="button"
              title={t("inspectorFill.details")}
              className={cn(
                "relative flex size-9 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
                open && "bg-accent text-foreground",
              )}
            >
              {hasPhotos ? <Camera className="size-4" /> : <MessageSquare className="size-4" />}
              {(missing > 0 || (a?.note ?? "") !== "") && (
                <span className={cn("absolute -right-1 -top-1 size-2.5 rounded-full", missing > 0 ? "bg-nao-conforme" : "bg-primary")} />
              )}
            </button>
          </Collapsible.Trigger>
        </div>
      </div>

      {q.kind === "texto_livre" && (
        <div className="mt-2 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-muted-foreground">{t("checklists.freeText")}</span>
            <ExperimentalBadge size="xs" />
          </div>
          <Textarea
            value={a?.textValue ?? ""}
            onChange={(e) => onChange({ textValue: e.target.value })}
            placeholder={t("inspectorFill.freeTextPlaceholder")}
            rows={2}
          />
        </div>
      )}

      <Collapsible.Content className="mt-3 space-y-3 rounded-lg bg-muted/40 p-3 sm:ml-[68px]">
        {q.kind === "conformidade" && (
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={a?.value === "atencao"}
              onChange={(e) => onChange({ value: e.target.checked ? "atencao" : "conforme" })}
              className="size-4 accent-[var(--atencao)]"
            />
            <AlertTriangle className="size-3.5 text-atencao" />
            {t("inspectorFill.approvedWithAttention")}
          </label>
        )}

        {hasPhotos && (
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">
              {t("inspectorFill.photos", { done: photoCount, total: q.photoSlots.length })}
              {missing > 0 && <span className="ml-2 text-nao-conforme">{t("inspectorFill.missingPhotos", { count: missing })}</span>}
            </p>
            <div className="flex flex-wrap gap-2">
              {q.photoSlots.map((slotLabel, i) => {
                const path = a?.photos[i];
                const key = `${q.id}:${i}`;
                return (
                  <label key={i} className="flex flex-col items-center gap-1">
                    <div
                      className={cn(
                        "relative flex size-16 items-center justify-center overflow-hidden rounded-lg border border-dashed bg-background",
                        path ? "border-conforme" : "border-border",
                      )}
                    >
                      {uploading.has(key) ? (
                        <Loader2 className="size-5 animate-spin text-muted-foreground" />
                      ) : path ? (
                        <Check className="size-5 text-conforme" />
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
                    <span className="max-w-16 truncate text-[10px] text-muted-foreground">{slotLabel}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <Textarea
          value={a?.note ?? ""}
          onChange={(e) => onChange({ note: e.target.value })}
          placeholder={t("inspectorFill.notePlaceholder")}
          rows={2}
          className="bg-background"
        />
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
