import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { formatLimitRange, groupLayoutOf, minReading, vehicleLabel, type AnswerValue, type Question } from "@inspev/schema";
import { useAsync } from "@/hooks/useAsync";
import { getChecklist, getResponse } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AuthedPhoto } from "@/components/AuthedPhoto";
import { ExperimentalBadge } from "@/components/ExperimentalBadge";
import { QuadrantDiagram } from "@/components/QuadrantDiagram";

const fmtDateTime = (d: Date) =>
  d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const answerBadge: Record<AnswerValue, "success" | "warning" | "danger" | "secondary"> = {
  conforme: "success",
  atencao: "warning",
  nao_conforme: "danger",
  nao_se_aplica: "secondary",
};

const ANSWER_LABEL_KEY: Record<AnswerValue, string> = {
  conforme: "laudo.conforming",
  atencao: "laudo.attention",
  nao_conforme: "laudo.nonConforming",
  nao_se_aplica: "laudo.notApplicable",
};

/** Pivot questions sharing a groupKey into row×column cells. */
function groupByKey(questions: Question[]) {
  const groups = new Map<string, Question[]>();
  for (const q of questions) {
    if (!q.groupKey) continue;
    const list = groups.get(q.groupKey) ?? [];
    list.push(q);
    groups.set(q.groupKey, list);
  }
  return [...groups.entries()].map(([key, qs]) => ({
    key,
    rows: [...new Set(qs.map((q) => q.rowLabel ?? ""))],
    cols: [...new Set(qs.map((q) => q.columnLabel ?? ""))],
    cellFor: (row: string, col: string) => qs.find((q) => (q.rowLabel ?? "") === row && (q.columnLabel ?? "") === col),
    layout: groupLayoutOf(qs),
    cells: qs,
  }));
}

export function ResponseDetailPage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const { data, loading, error } = useAsync(async () => {
    const response = await getResponse(id);
    const template = await getChecklist(response.templateId);
    return { response, template };
  }, [id]);

  if (loading) return <DetailSkeleton />;
  if (error || !data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <p className="text-sm text-nao-conforme">{t("response.loadError", { message: error?.message ?? t("response.notFound") })}</p>
      </div>
    );
  }

  const { response, template } = data;
  const answerByQuestion = new Map(response.answers.map((a) => [a.questionId, a]));
  const nonConf = response.answers.filter((a) => a.value === "nao_conforme").length;
  const approved = nonConf === 0;
  const flatQuestions = template.questions.filter((q) => !q.groupKey);
  const groups = groupByKey(template.questions);

  return (
    <div className="space-y-6">
      <BackLink />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-mono text-2xl font-bold tracking-tight">{vehicleLabel(response)}</h1>
          <p className="text-sm text-muted-foreground">{template.name}</p>
        </div>
        <Badge variant={approved ? "success" : "danger"}>{approved ? t("response.approved") : t("response.failed")}</Badge>
      </div>

      <Card>
        <CardContent className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
          <Meta label={t("response.started")} value={fmtDateTime(response.startedAt)} />
          <Meta label={t("response.completed")} value={response.completedAt ? fmtDateTime(response.completedAt) : "—"} />
          <Meta label={t("response.questions")} value={String(response.answers.length)} />
          <Meta label={t("response.failures")} value={String(nonConf)} accent={nonConf > 0 ? "nao-conforme" : undefined} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("response.answers")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {flatQuestions.map((q, i) => {
            const a = answerByQuestion.get(q.id);
            return (
              <div key={q.id} className="border-t border-border/60 pt-4 first:border-t-0 first:pt-0">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                  <p className="text-sm font-medium"><span className="mr-2 font-mono text-xs text-muted-foreground">{q.itemCode ?? String(i + 1).padStart(2, "0")}</span>{q.text}</p>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {q.kind === "numerico" && a?.numberValue != null && (
                      <span className="font-mono text-sm font-semibold tabular-nums">{a.numberValue.toFixed(q.decimals)} {q.unit}</span>
                    )}
                    {q.kind !== "texto_livre" &&
                      (a?.value ? (
                        <Badge variant={answerBadge[a.value]} className="shrink-0">{t(ANSWER_LABEL_KEY[a.value])}</Badge>
                      ) : (
                        <Badge variant="muted" className="shrink-0">{t("response.noAnswer")}</Badge>
                      ))}
                  </div>
                </div>
                {q.kind === "numerico" && formatLimitRange(q.min, q.max, q.unit) && (
                  <p className="mt-1 text-xs text-muted-foreground">{t("response.range", { range: formatLimitRange(q.min, q.max, q.unit) })}</p>
                )}
                {q.kind === "texto_livre" && (
                  <div className="mt-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-muted-foreground">{t("checklists.freeText")}</span>
                      <ExperimentalBadge size="xs" />
                    </div>
                    <p className="text-sm text-foreground">{a?.textValue || <span className="text-muted-foreground">{t("response.noAnswer")}</span>}</p>
                  </div>
                )}
                {a?.note && <p className="mt-1.5 text-sm text-muted-foreground">{a.note}</p>}
                {a && a.photos.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-3">
                    {a.photos.map((photo) => {
                      const file = photo.photoPath.split("/").pop()!;
                      return (
                        <div key={photo.slot}>
                          <AuthedPhoto
                            responseId={response.id}
                            questionId={q.id}
                            file={file}
                            alt={photo.slot}
                            className="h-28 w-28 rounded-lg border border-border object-cover"
                          />
                          <p className="mt-1 max-w-28 truncate text-center text-xs text-muted-foreground">{photo.slot}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {groups.map((g) => (
            <div key={g.key} className="border-t border-border/60 pt-4">
              <p className="mb-2 text-sm font-medium">{g.key}</p>
              {g.layout === "quadrantes" ? (
                <QuadrantDiagram
                  rows={g.rows}
                  cols={g.cols}
                  size={180}
                  unit={g.cells.find((q) => q.kind === "numerico")?.unit}
                  minLabel={t("quadrants.min")}
                  min={minReading(g.cells.map((q) => answerByQuestion.get(q.id)?.numberValue))}
                  cell={(row, col) => {
                    const q = g.cellFor(row, col);
                    const a = q ? answerByQuestion.get(q.id) : undefined;
                    return (
                      <span className="rounded bg-background/90 px-1 text-sm font-semibold tabular-nums">
                        {a?.numberValue != null ? a.numberValue.toLocaleString("pt-BR") : "—"}
                      </span>
                    );
                  }}
                />
              ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <th className="border-b border-border/60 p-2 text-left text-xs text-muted-foreground"></th>
                      {g.cols.map((col) => (
                        <th key={col} className="border-b border-border/60 p-2 text-left text-xs text-muted-foreground">{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {g.rows.map((row) => (
                      <tr key={row}>
                        <td className="border-b border-border/40 p-2 font-medium">{row}</td>
                        {g.cols.map((col) => {
                          const q = g.cellFor(row, col);
                          const a = q ? answerByQuestion.get(q.id) : undefined;
                          const text =
                            q?.kind === "numerico"
                              ? a?.numberValue != null
                                ? `${a.numberValue}${q.unit ? ` ${q.unit}` : ""}`
                                : "—"
                              : a?.value
                                ? t(ANSWER_LABEL_KEY[a.value])
                                : "—";
                          return (
                            <td key={col} className="border-b border-border/40 p-2">{text}</td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function BackLink() {
  const { t } = useTranslation();
  return (
    <Link to="/" className="text-sm font-medium text-muted-foreground hover:text-foreground">{t("response.backToDashboard")}</Link>
  );
}

function Meta({ label, value, accent }: { label: string; value: string; accent?: "nao-conforme" }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`mt-0.5 text-sm font-medium ${accent === "nao-conforme" ? "text-nao-conforme" : ""}`}>{value}</p>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6">
      <BackLink />
      <div className="h-10 w-48 animate-pulse rounded bg-muted" />
      <div className="h-24 animate-pulse rounded-xl bg-muted" />
      <div className="h-72 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
