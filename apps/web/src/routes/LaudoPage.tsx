import { OsTimeline } from "@/components/OsTimeline";
import { QuadrantDiagram } from "@/components/QuadrantDiagram";
import { SignatureCapture, SignatureView } from "@/components/SignatureCapture";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Download, FileCheck2, Plus, Trash2 } from "lucide-react";
import {
  CERTIFICATE_TYPE_LABELS,
  type CertificateType,
  groupLayoutOf,
  minReading,
  type LaudoMeasurement,
  type LaudoView,
  type UpsertOrdemServicoLaudo,
  VEHICLE_REGISTRATION_KEYS,
  type VehicleRegistration,
} from "@inspev/schema";
import { clearLaudoSignature, signLaudo, signLaudoAsRt, getLaudo, issueCertificate, fetchLaudoPdfBlobUrl, fetchCertificatePdfBlobUrl, saveLaudo, listInspectors } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { VehicleRegistrationFields } from "@/components/VehicleRegistrationFields";
import { useSession } from "@/lib/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { PdfLinkButton } from "@/components/PdfLinkButton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { useLiveUpdates } from "@/lib/live";

const VERDICT_BADGE: Record<string, "success" | "warning" | "danger" | "secondary"> = {
  conforme: "success",
  atencao: "warning",
  nao_conforme: "danger",
  nao_se_aplica: "secondary",
};

const VERDICT_LABEL_KEY: Record<string, string> = {
  conforme: "laudo.conforming",
  atencao: "laudo.attention",
  nao_conforme: "laudo.nonConforming",
  nao_se_aplica: "laudo.notApplicable",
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
      layout: groupLayoutOf(ms),
      cells: ms,
    })),
  };
}

export function LaudoPage() {
  const { t } = useTranslation();
  const { id: osId = "" } = useParams();
  const { has } = useSession();
  const { data, loading, error, reload } = useAsync(() => getLaudo(osId), [osId]);
  useLiveUpdates(reload, ["ordens-servico", "responses", "certificates"]);

  if (!has("laudos.view")) return <p className="text-sm text-muted-foreground">{t("common.noPermission")}</p>;
  if (loading) return <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-muted/40" />;
  if (error || !data) {
    return (
      <div className="space-y-4">
        <BackLink osId={osId} />
        <p className="text-sm text-destructive">{t("laudo.loadError", { message: error?.message })}</p>
      </div>
    );
  }

  return (
    <div className="animate-in space-y-8 pb-16">
      <BackLink osId={osId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("laudo.headerTitle", { numero: String(data.ordemServico.numero).padStart(6, "0") })}</h1>
          <p className="text-sm text-muted-foreground">{data.ordemServico.veiculoPlaca ?? data.ordemServico.veiculoChassi} · {data.ordemServico.clienteNome}</p>
        </div>
        <PdfLinkButton fetchUrl={() => fetchLaudoPdfBlobUrl(osId)} className={buttonVariants({ variant: "outline" })}>
          <Download />
          {t("laudo.downloadPdf")}
        </PdfLinkButton>
      </div>

      <LaudoForm osId={osId} initialLaudo={data.laudo} onSaved={reload} />
      <SignaturesCard osId={osId} view={data} onChanged={reload} />
      {has("os.view") && <OsTimeline osId={osId} />}

      {data.response && (
        <Card className="p-6 space-y-4 border-border/80 bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-lg font-bold tracking-tight">{t("laudo.fieldInspectionTitle")}</h2>
              <p className="text-sm text-muted-foreground">
                {t("laudo.inspectorLabel")} <strong>{data.ordemServico.inspetorNome ?? t("workOrders.unassigned")}</strong>
                {" · "}
                {t("laudo.completedAtLabel", {
                  date: data.response.completedAt
                    ? new Date(data.response.completedAt).toLocaleString("pt-BR")
                    : "—",
                })}
              </p>
            </div>
            <Link to={`/responses/${data.response.id}`}>
              <Button variant="outline" size="sm" className="gap-1.5 font-semibold">
                <FileCheck2 className="size-4 text-primary" />
                {t("laudo.viewAllResponses", { count: data.response.answers.length })}
              </Button>
            </Link>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Badge variant="success" className="font-semibold">
              ✓ {t("laudo.countConforming", { count: data.response.answers.filter((a) => a.value === "conforme").length })}
            </Badge>
            {data.response.answers.filter((a) => a.value === "nao_conforme").length > 0 ? (
              <Badge variant="danger" className="font-semibold">
                ✕ {t("laudo.countNonConforming", { count: data.response.answers.filter((a) => a.value === "nao_conforme").length })}
              </Badge>
            ) : (
              <Badge variant="outline" className="font-medium text-muted-foreground">
                {t("laudo.zeroNonConformities")}
              </Badge>
            )}
            <Badge variant="secondary" className="font-medium">
              {t("laudo.countMeasurements", { count: data.measurements.length })}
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
  const { t } = useTranslation();
  return (
    <Link to={`/ordens-servico/${osId}`} className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" />
      {t("laudo.backToOs")}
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
  const { t } = useTranslation();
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
      setError(e instanceof Error ? e.message : t("laudo.saveError"));
    } finally {
      setSaving(false);
    }
  }

  const readOnly = !has("laudos.edit");

  const registro = Object.fromEntries(VEHICLE_REGISTRATION_KEYS.map((k) => [k, form[k] ?? null])) as VehicleRegistration;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("laudo.blockTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("laudo.blockHint")}</p>
      </CardHeader>
      <CardContent className="space-y-6">
        <LaudoSection title={t("laudo.ownerSection")} who={t("laudo.whoOs")}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Labeled label={t("laudo.fields.proprietario")}><Input disabled={readOnly} value={form.proprietarioNome ?? ""} onChange={(e) => field("proprietarioNome", e.target.value)} /></Labeled>
            <Labeled label={t("laudo.fields.documento")}><Input disabled={readOnly} value={form.proprietarioDocumento ?? ""} onChange={(e) => field("proprietarioDocumento", e.target.value)} /></Labeled>
            <Labeled label={t("laudo.fields.chassi")}><Input disabled={readOnly} value={form.chassi ?? ""} onChange={(e) => field("chassi", e.target.value)} /></Labeled>
          </div>
        </LaudoSection>

        <LaudoSection title={t("laudo.vehicleSection")} who={t("laudo.whoReception")}>
          <VehicleRegistrationFields value={registro} readOnly={readOnly} onChange={(next) => setForm((f) => ({ ...f, ...next }))} />
        </LaudoSection>

        <LaudoSection title={t("laudo.ambientSection")} who={t("laudo.whoInspector")}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Labeled label={t("laudo.fields.temperatura")}><Input disabled={readOnly} type="number" value={form.ambienteTemperatura ?? ""} onChange={(e) => field("ambienteTemperatura", e.target.value ? Number(e.target.value) : null)} /></Labeled>
            <Labeled label={t("laudo.fields.umidade")}><Input disabled={readOnly} type="number" value={form.ambienteUmidade ?? ""} onChange={(e) => field("ambienteUmidade", e.target.value ? Number(e.target.value) : null)} /></Labeled>
          </div>
        <div className="space-y-2">
          <Label>{t("laudo.stageTimes")}</Label>
          {horarios.map(([etapa, hora], i) => (
            <div key={i} className="flex gap-2">
              <Input
                disabled={readOnly}
                value={etapa}
                placeholder={t("laudo.stagePlaceholder")}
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
              {t("laudo.addTime")}
            </Button>
          )}
        </div>
        </LaudoSection>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {!readOnly && (
          <div className="flex justify-end">
            <Button onClick={save} disabled={saving}>{saving ? t("common.saving") : t("common.save")}</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function LaudoSection({ title, who, children }: { title: string; who: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border/70 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">{who}</span>
      </div>
      {children}
    </section>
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
  const { t } = useTranslation();
  const { flat, groups } = groupMeasurements(measurements);
  if (flat.length === 0 && groups.length === 0) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("laudo.measurementsTitle")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {flat.length > 0 && (
          <div className="space-y-2">
            {flat.map((m) => (
              <div key={m.questionId} className="flex items-center justify-between gap-3 border-b border-border/40 pb-2 text-sm last:border-0">
                <span>{m.label}{m.instrumentCode ? <span className="ml-1 text-xs text-muted-foreground">· {m.instrumentCode}</span> : null}</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono tabular-nums">{m.value != null ? `${m.value.toFixed(m.decimals)} ${m.unit}` : "—"}</span>
                  {m.verdict && <Badge variant={VERDICT_BADGE[m.verdict]}>{t(VERDICT_LABEL_KEY[m.verdict] ?? m.verdict)}</Badge>}
                </span>
              </div>
            ))}
          </div>
        )}
        {groups.map((g) => (
          <div key={g.key}>
            <p className="mb-2 text-sm font-medium">{g.key}</p>
            {g.layout === "quadrantes" ? (
              <QuadrantDiagram
                rows={g.rows}
                cols={g.cols}
                size={180}
                unit={g.cells[0]?.unit}
                minLabel={t("quadrants.min")}
                min={minReading(g.cells.map((m) => m.value))}
                cell={(row, col) => {
                  const m = g.cellFor(row, col);
                  return (
                    <span className="rounded bg-background/90 px-1 text-sm font-semibold tabular-nums">
                      {m?.value != null ? m.value.toFixed(m.decimals) : "—"}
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
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function CertificatesCard({ view, onIssued }: { view: LaudoView; onIssued: () => void }) {
  const { t } = useTranslation();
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
      setError(e instanceof Error ? e.message : t("laudo.issueError"));
    } finally {
      setIssuing(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("certificates.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {view.certificates.length === 0 && <p className="text-sm text-muted-foreground">{t("laudo.noCertificatesForOs")}</p>}
        {view.certificates.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 p-3 text-sm">
            <span className="flex items-center gap-2">
              <FileCheck2 className="size-4 text-muted-foreground" />
              {CERTIFICATE_TYPE_LABELS[c.tipo]} Nº {c.numero}
              <Badge variant={c.status === "ativo" ? "success" : "muted"}>{t(`certificateStatus.${c.status}`)}</Badge>
            </span>
            {c.pdfPath && (
              <PdfLinkButton fetchUrl={() => fetchCertificatePdfBlobUrl(c.id)} className="text-primary hover:underline">
                {t("workOrders.downloadPdf")}
              </PdfLinkButton>
            )}
          </div>
        ))}

        {has("certificates.issue") && (
          <div className="space-y-3 border-t border-border/60 pt-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label className="text-xs">{t("laudo.certTypeLabel")}</Label>
                <Select value={tipo} onChange={(e) => setTipo(e.target.value as CertificateType)} className="w-full">
                  {Object.entries(CERTIFICATE_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t("laudo.validUntilLabel")}</Label>
                <Input type="date" value={validoAte} onChange={(e) => setValidoAte(e.target.value)} className="w-full" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">{t("laudo.technicalLeadLabel")}</Label>
                <Select value={responsavelTecnicoId} onChange={(e) => setResponsavelTecnicoId(e.target.value)} className="w-full">
                  <option value="">{t("accessControl.noneOption")}</option>
                  {rts.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={issue} disabled={issuing} className="w-full sm:w-auto font-semibold">
                {issuing ? t("laudo.issuing") : t("laudo.issueCertificate")}
              </Button>
            </div>
          </div>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

/**
 * Who signs the laudo: the inspector (drawn on the phone at submit, or their
 * signature on file) and the Responsável Técnico — with the RT's signature on
 * file in one click, or drawn here by the logged-in user.
 */
function SignaturesCard({ osId, view, onChanged }: { osId: string; view: LaudoView; onChanged: () => void }) {
  const { t } = useTranslation();
  const { has } = useSession();
  const canEdit = has("laudos.edit");
  const inspectorsQ = useAsync(listInspectors, []);
  const rts = (inspectorsQ.data ?? []).filter((i) => i.isResponsavelTecnico);
  const [rtId, setRtId] = useState("");
  const [drawing, setDrawing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { inspector, rt } = view.signatures;
  const fmt = (d: Date) => d.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });

  useEffect(() => {
    if (!rtId) {
      const withSig = rts.find((r) => r.hasSignature);
      if (withSig) setRtId(withSig.id);
    }
  }, [rts, rtId]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setDrawing(false);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const selectedRt = rts.find((r) => r.id === rtId);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("signature.laudoTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("signature.laudoHint")}</p>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-border/70 p-4">
          <p className="text-sm font-semibold">{t("signature.inspector")}</p>
          {inspector ? (
            <>
              <SignatureView sig={inspector} />
              <p className="text-xs text-muted-foreground">{inspector.signerName} · {fmt(inspector.signedAt)}</p>
            </>
          ) : (
            <p className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
              {view.response ? t("signature.inspectorMissing") : t("signature.inspectorPending")}
            </p>
          )}
        </div>

        <div className="space-y-2 rounded-xl border border-border/70 p-4">
          <p className="text-sm font-semibold">{t("signature.rt")}</p>
          {rt ? (
            <>
              <SignatureView sig={rt} />
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-muted-foreground">{rt.signerName} · {fmt(rt.signedAt)}</p>
                {canEdit && (
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={busy} onClick={() => run(() => clearLaudoSignature(osId))}>
                    {t("signature.remove")}
                  </Button>
                )}
              </div>
            </>
          ) : !canEdit ? (
            <p className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">{t("signature.rtPending")}</p>
          ) : drawing ? (
            <SignatureCapture busy={busy} confirmLabel={t("signature.signNow")} onCancel={() => setDrawing(false)} onConfirm={(d) => run(() => signLaudo(osId, d))} />
          ) : (
            <div className="space-y-3">
              {rts.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={rtId} onChange={(e) => setRtId(e.target.value)} className="h-9 min-w-44 flex-1">
                    <option value="">{t("signature.chooseRt")}</option>
                    {rts.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}{r.hasSignature ? "" : ` (${t("signature.noneOnFile")})`}</option>
                    ))}
                  </Select>
                  <Button size="sm" disabled={busy || !selectedRt?.hasSignature} onClick={() => run(() => signLaudoAsRt(osId, rtId))}>
                    {t("signature.signWithSaved")}
                  </Button>
                </div>
              )}
              <Button size="sm" variant="outline" onClick={() => setDrawing(true)}>{t("signature.drawAsMe")}</Button>
              {rts.length === 0 && <p className="text-xs text-muted-foreground">{t("signature.noRtHint")}</p>}
            </div>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>
      </CardContent>
    </Card>
  );
}
