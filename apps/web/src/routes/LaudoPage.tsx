import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download, FileCheck2, Plus, Trash2 } from "lucide-react";
import {
  CERTIFICATE_TYPE_LABELS,
  type CertificateType,
  type LaudoMeasurement,
  type LaudoView,
  type UpsertOrdemServicoLaudo,
} from "@inspev/schema";
import { getLaudo, issueCertificate, laudoPdfUrl, certificatePdfUrl, saveLaudo, listInspectors } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";

const VERDICT_BADGE: Record<string, "success" | "warning" | "danger" | "secondary"> = {
  conforme: "success",
  atencao: "warning",
  nao_conforme: "danger",
  nao_se_aplica: "secondary",
};

function groupMeasurements(measurements: LaudoMeasurement[]) {
  const flat = measurements.filter((m) => !m.groupKey);
  const groups = new Map<string, LaudoMeasurement[]>();
  for (const m of measurements) {
    if (!m.groupKey) continue;
    const list = groups.get(m.groupKey) ?? [];
    list.push(m);
    groups.set(m.groupKey, list);
  }
  return {
    flat,
    groups: [...groups.entries()].map(([key, ms]) => ({
      key,
      rows: [...new Set(ms.map((m) => m.rowLabel ?? ""))],
      cols: [...new Set(ms.map((m) => m.columnLabel ?? ""))],
      cellFor: (row: string, col: string) => ms.find((m) => (m.rowLabel ?? "") === row && (m.columnLabel ?? "") === col),
    })),
  };
}

export function LaudoPage() {
  const { id: osId = "" } = useParams();
  const { has } = useSession();
  const { data, loading, error, reload } = useAsync(() => getLaudo(osId), [osId]);

  if (!has("laudos.view")) return <p className="text-sm text-muted-foreground">Sem permissão para ver laudos.</p>;
  if (loading) return <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-muted/40" />;
  if (error || !data) {
    return (
      <div className="space-y-4">
        <BackLink osId={osId} />
        <p className="text-sm text-destructive">Erro ao carregar laudo: {error?.message}</p>
      </div>
    );
  }

  return (
    <div className="animate-in space-y-8 pb-16">
      <BackLink osId={osId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Laudo — OS Nº {String(data.ordemServico.numero).padStart(6, "0")}</h1>
          <p className="text-sm text-muted-foreground">{data.ordemServico.veiculoPlaca ?? data.ordemServico.veiculoChassi} · {data.ordemServico.clienteNome}</p>
        </div>
        <a href={laudoPdfUrl(osId)} target="_blank" rel="noreferrer">
          <Button variant="outline">
            <Download />
            Baixar laudo em PDF
          </Button>
        </a>
      </div>

      <LaudoForm osId={osId} initialLaudo={data.laudo} onSaved={reload} />

      {data.response && (
        <Card className="p-6 space-y-4 border-border/80 bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-lg font-bold tracking-tight">Inspeção Realizada em Campo</h2>
              <p className="text-sm text-muted-foreground">
                Inspetor: <strong>{data.ordemServico.inspetorNome ?? "Carlos Silva"}</strong> · Concluída em{" "}
                {data.response.completedAt
                  ? new Date(data.response.completedAt).toLocaleString("pt-BR")
                  : "—"}
              </p>
            </div>
            <Link to={`/responses/${data.response.id}`}>
              <Button variant="outline" size="sm" className="gap-1.5 font-semibold">
                <FileCheck2 className="size-4 text-primary" />
                Ver todas as {data.response.answers.length} respostas e fotos
              </Button>
            </Link>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Badge variant="success" className="font-semibold">
              ✓ {data.response.answers.filter((a) => a.value === "conforme").length} Conformes
            </Badge>
            {data.response.answers.filter((a) => a.value === "nao_conforme").length > 0 ? (
              <Badge variant="danger" className="font-semibold">
                ✕ {data.response.answers.filter((a) => a.value === "nao_conforme").length} Não conformes
              </Badge>
            ) : (
              <Badge variant="outline" className="font-medium text-muted-foreground">
                0 Não conformidades
              </Badge>
            )}
            <Badge variant="secondary" className="font-medium">
              {data.measurements.length} Medições registradas
            </Badge>
          </div>
        </Card>
      )}

      <MeasurementsCard measurements={data.measurements} />
      <CertificatesCard view={data} onIssued={reload} />
    </div>
  );
}

function BackLink({ osId }: { osId: string }) {
  return (
    <Link to={`/ordens-servico/${osId}`} className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" />
      Voltar à OS
    </Link>
  );
}

function LaudoForm({
  osId,
  initialLaudo,
  onSaved,
}: {
  osId: string;
  initialLaudo: LaudoView["laudo"];
  onSaved: () => void;
}) {
  const { has } = useSession();
  const [form, setForm] = useState<UpsertOrdemServicoLaudo>(() => ({ ...initialLaudo }));
  const [horarios, setHorarios] = useState<[string, string][]>(() => Object.entries(initialLaudo.horarios));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function field<K extends keyof UpsertOrdemServicoLaudo>(key: K, value: UpsertOrdemServicoLaudo[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await saveLaudo(osId, { ...form, horarios: Object.fromEntries(horarios.filter(([k]) => k.trim())) });
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  const readOnly = !has("laudos.edit");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Bloco A/C — Identificação e ambiente</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Labeled label="Proprietário"><Input disabled={readOnly} value={form.proprietarioNome ?? ""} onChange={(e) => field("proprietarioNome", e.target.value)} /></Labeled>
          <Labeled label="CPF/CNPJ"><Input disabled={readOnly} value={form.proprietarioDocumento ?? ""} onChange={(e) => field("proprietarioDocumento", e.target.value)} /></Labeled>
          <Labeled label="Chassi"><Input disabled={readOnly} value={form.chassi ?? ""} onChange={(e) => field("chassi", e.target.value)} /></Labeled>
          <Labeled label="Renavam"><Input disabled={readOnly} value={form.renavam ?? ""} onChange={(e) => field("renavam", e.target.value)} /></Labeled>
          <Labeled label="Marca/Modelo"><Input disabled={readOnly} value={form.marcaModelo ?? ""} onChange={(e) => field("marcaModelo", e.target.value)} /></Labeled>
          <Labeled label="Cor"><Input disabled={readOnly} value={form.cor ?? ""} onChange={(e) => field("cor", e.target.value)} /></Labeled>
          <Labeled label="Ano fabricação"><Input disabled={readOnly} type="number" value={form.anoFabricacao ?? ""} onChange={(e) => field("anoFabricacao", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          <Labeled label="Ano modelo"><Input disabled={readOnly} type="number" value={form.anoModelo ?? ""} onChange={(e) => field("anoModelo", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          <Labeled label="Espécie/Tipo"><Input disabled={readOnly} value={form.especieTipo ?? ""} onChange={(e) => field("especieTipo", e.target.value)} /></Labeled>
          <Labeled label="Combustível"><Input disabled={readOnly} value={form.combustivel ?? ""} onChange={(e) => field("combustivel", e.target.value)} /></Labeled>
          <Labeled label="Potência/Cilindrada"><Input disabled={readOnly} value={form.potenciaCilindrada ?? ""} onChange={(e) => field("potenciaCilindrada", e.target.value)} /></Labeled>
          <Labeled label="Nº lugares"><Input disabled={readOnly} type="number" value={form.numLugares ?? ""} onChange={(e) => field("numLugares", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          <Labeled label="Carroceria"><Input disabled={readOnly} value={form.carroceria ?? ""} onChange={(e) => field("carroceria", e.target.value)} /></Labeled>
          <Labeled label="Qtd. eixos"><Input disabled={readOnly} type="number" value={form.qtdEixos ?? ""} onChange={(e) => field("qtdEixos", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          <Labeled label="Qtd. rodas"><Input disabled={readOnly} type="number" value={form.qtdRodas ?? ""} onChange={(e) => field("qtdRodas", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          <Labeled label="Tara (kg)"><Input disabled={readOnly} type="number" value={form.taraKg ?? ""} onChange={(e) => field("taraKg", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          <Labeled label="PBT (kg)"><Input disabled={readOnly} type="number" value={form.pbtKg ?? ""} onChange={(e) => field("pbtKg", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          <Labeled label="CMT (kg)"><Input disabled={readOnly} type="number" value={form.cmtKg ?? ""} onChange={(e) => field("cmtKg", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          <Labeled label="Temperatura (°C)"><Input disabled={readOnly} type="number" value={form.ambienteTemperatura ?? ""} onChange={(e) => field("ambienteTemperatura", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          <Labeled label="Umidade (%)"><Input disabled={readOnly} type="number" value={form.ambienteUmidade ?? ""} onChange={(e) => field("ambienteUmidade", e.target.value ? Number(e.target.value) : null)} /></Labeled>
        </div>

        <div className="space-y-2">
          <Label>Horários das etapas</Label>
          {horarios.map(([etapa, hora], i) => (
            <div key={i} className="flex gap-2">
              <Input
                disabled={readOnly}
                value={etapa}
                placeholder="Etapa"
                onChange={(e) => setHorarios((h) => h.map((x, xi) => (xi === i ? [e.target.value, x[1]] : x)))}
              />
              <Input
                disabled={readOnly}
                value={hora}
                placeholder="HH:MM"
                className="w-28"
                onChange={(e) => setHorarios((h) => h.map((x, xi) => (xi === i ? [x[0], e.target.value] : x)))}
              />
              {!readOnly && (
                <Button type="button" variant="ghost" size="icon" onClick={() => setHorarios((h) => h.filter((_, xi) => xi !== i))}>
                  <Trash2 />
                </Button>
              )}
            </div>
          ))}
          {!readOnly && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setHorarios((h) => [...h, ["", ""]])}>
              <Plus />
              Adicionar horário
            </Button>
          )}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {!readOnly && (
          <div className="flex justify-end">
            <Button onClick={save} disabled={saving}>{saving ? "Salvando…" : "Salvar"}</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Labeled({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

function MeasurementsCard({ measurements }: { measurements: LaudoMeasurement[] }) {
  const { flat, groups } = groupMeasurements(measurements);
  if (flat.length === 0 && groups.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Medições</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {flat.length > 0 && (
          <div className="space-y-2">
            {flat.map((m) => (
              <div key={m.questionId} className="flex items-center justify-between gap-3 border-b border-border/40 pb-2 text-sm last:border-0">
                <span>{m.label}{m.instrumentCode ? <span className="ml-1 text-xs text-muted-foreground">· {m.instrumentCode}</span> : null}</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono tabular-nums">{m.value != null ? `${m.value.toFixed(m.decimals)} ${m.unit}` : "—"}</span>
                  {m.verdict && <Badge variant={VERDICT_BADGE[m.verdict]}>{m.verdict}</Badge>}
                </span>
              </div>
            ))}
          </div>
        )}
        {groups.map((g) => (
          <div key={g.key}>
            <p className="mb-2 text-sm font-medium">{g.key}</p>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr>
                    <th className="border-b border-border/60 p-2 text-left text-xs text-muted-foreground"></th>
                    {g.cols.map((col) => <th key={col} className="border-b border-border/60 p-2 text-left text-xs text-muted-foreground">{col}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((row) => (
                    <tr key={row}>
                      <td className="border-b border-border/40 p-2 font-medium">{row}</td>
                      {g.cols.map((col) => {
                        const m = g.cellFor(row, col);
                        return (
                          <td key={col} className="border-b border-border/40 p-2">
                            {m?.value != null ? `${m.value.toFixed(m.decimals)} ${m.unit}` : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function CertificatesCard({ view, onIssued }: { view: LaudoView; onIssued: () => void }) {
  const { has } = useSession();
  const inspectorsQ = useAsync(listInspectors, []);
  const rts = (inspectorsQ.data ?? []).filter((i) => i.isResponsavelTecnico);

  const [tipo, setTipo] = useState<CertificateType>("csv");
  const [validoAte, setValidoAte] = useState("");
  const [responsavelTecnicoId, setResponsavelTecnicoId] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function issue() {
    setIssuing(true);
    setError(null);
    try {
      await issueCertificate({
        ordemServicoId: view.ordemServico.id,
        tipo,
        validoAte: validoAte ? new Date(validoAte) : null,
        responsavelTecnicoId: responsavelTecnicoId || null,
      });
      onIssued();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao emitir.");
    } finally {
      setIssuing(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Certificados</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {view.certificates.length === 0 && <p className="text-sm text-muted-foreground">Nenhum certificado emitido para esta OS.</p>}
        {view.certificates.map((c) => (
          <div key={c.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 p-3 text-sm">
            <span className="flex items-center gap-2">
              <FileCheck2 className="size-4 text-muted-foreground" />
              {CERTIFICATE_TYPE_LABELS[c.tipo]} Nº {c.numero}
              <Badge variant={c.status === "ativo" ? "success" : "muted"}>{c.status}</Badge>
            </span>
            {c.pdfPath && (
              <a href={certificatePdfUrl(c.id)} target="_blank" rel="noreferrer" className="text-primary hover:underline">Baixar PDF</a>
            )}
          </div>
        ))}

        {has("certificates.issue") && (
          <div className="flex flex-wrap items-end gap-3 border-t border-border/60 pt-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Tipo</Label>
              <Select value={tipo} onChange={(e) => setTipo(e.target.value as CertificateType)}>
                {Object.entries(CERTIFICATE_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Válido até</Label>
              <Input type="date" value={validoAte} onChange={(e) => setValidoAte(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Responsável Técnico</Label>
              <Select value={responsavelTecnicoId} onChange={(e) => setResponsavelTecnicoId(e.target.value)}>
                <option value="">Nenhum</option>
                {rts.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </Select>
            </div>
            <Button onClick={issue} disabled={issuing}>{issuing ? "Emitindo…" : "Emitir certificado"}</Button>
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
