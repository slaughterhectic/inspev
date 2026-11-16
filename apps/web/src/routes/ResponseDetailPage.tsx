import { Link, useParams } from "react-router-dom";
import { ANSWER_LABELS, formatLimitRange, vehicleLabel, type AnswerValue } from "@inspec/schema";
import { useAsync } from "@/hooks/useAsync";
import { getChecklist, getResponse, photoUrl } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

const fmtDateTime = (d: Date) =>
  d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

const answerBadge: Record<AnswerValue, "success" | "warning" | "danger" | "secondary"> = {
  conforme: "success",
  atencao: "warning",
  nao_conforme: "danger",
  nao_se_aplica: "secondary",
};

export function ResponseDetailPage() {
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
        <p className="text-sm text-nao-conforme">
          Erro ao carregar inspeção: {error?.message ?? "não encontrada"}
        </p>
      </div>
    );
  }

  const { response, template } = data;
  const answerByQuestion = new Map(response.answers.map((a) => [a.questionId, a]));
  const nonConf = response.answers.filter((a) => a.value === "nao_conforme").length;
  const approved = nonConf === 0;

  return (
    <div className="space-y-6">
      <BackLink />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-mono text-2xl font-bold tracking-tight">
            {vehicleLabel(response)}
          </h1>
          <p className="text-sm text-muted-foreground">{template.name}</p>
        </div>
        <Badge variant={approved ? "success" : "danger"}>
          {approved ? "Aprovado" : "Reprovado"}
        </Badge>
      </div>

      <Card>
        <CardContent className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
          <Meta label="Iniciada" value={fmtDateTime(response.startedAt)} />
          <Meta
            label="Concluída"
            value={response.completedAt ? fmtDateTime(response.completedAt) : "—"}
          />
          <Meta label="Questões" value={String(response.answers.length)} />
          <Meta
            label="Reprovações"
            value={String(nonConf)}
            accent={nonConf > 0 ? "nao-conforme" : undefined}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Respostas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {template.questions.map((q, i) => {
            const a = answerByQuestion.get(q.id);
            return (
              <div
                key={q.id}
                className="border-t border-border/60 pt-4 first:border-t-0 first:pt-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-medium">
                    {i + 1}. {q.text}
                  </p>
                  <div className="flex shrink-0 items-center gap-2">
                    {q.kind === "numerico" && a?.numberValue != null && (
                      <span className="font-mono text-sm font-semibold tabular-nums">
                        {a.numberValue.toFixed(q.decimals)} {q.unit}
                      </span>
                    )}
                    {a ? (
                      <Badge variant={answerBadge[a.value]} className="shrink-0">
                        {ANSWER_LABELS[a.value]}
                      </Badge>
                    ) : (
                      <Badge variant="muted" className="shrink-0">
                        Sem resposta
                      </Badge>
                    )}
                  </div>
                </div>
                {q.kind === "numerico" && formatLimitRange(q.min, q.max, q.unit) && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Faixa: {formatLimitRange(q.min, q.max, q.unit)}
                  </p>
                )}
                {a?.note && <p className="mt-1.5 text-sm text-muted-foreground">{a.note}</p>}
                {a?.photoPath && (
                  <a
                    href={photoUrl(response.id, a.photoPath)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block"
                  >
                    <img
                      src={photoUrl(response.id, a.photoPath)}
                      alt={`Foto — ${q.text}`}
                      className="h-28 w-28 rounded-lg border border-border object-cover"
                    />
                  </a>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/" className="text-sm font-medium text-muted-foreground hover:text-foreground">
      ‹ Voltar ao painel
    </Link>
  );
}

function Meta({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: "nao-conforme";
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`mt-0.5 text-sm font-medium ${accent === "nao-conforme" ? "text-nao-conforme" : ""}`}>
        {value}
      </p>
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
