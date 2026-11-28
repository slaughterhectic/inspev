import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ExternalLink, FileText, ScanText } from "lucide-react";
import {
  DOCUMENTO_TIPO_LABELS,
  SERVICE_TYPE_LABELS,
  ServiceType,
  UpdateSolicitacao,
  type Solicitacao,
  type SolicitacaoDocumento,
  type VehicleRegistration,
} from "@inspev/schema";
import {
  converterSolicitacao,
  fetchSolicitacaoDocumentoUrl,
  getSolicitacao,
  recusarSolicitacao,
  updateSolicitacao,
} from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useToast } from "@/components/ui/toast";
import { useSession } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { VehicleRegistrationFields } from "@/components/VehicleRegistrationFields";
import { cn, fmtOsNumero, formatCpfCnpj } from "@/lib/utils";
import { STATUS_VARIANT, fmtSlot } from "@/routes/SolicitacoesPage";

type Draft = {
  tipoServico: Solicitacao["tipoServico"];
  clienteNome: string;
  clienteDocumento: string;
  clienteTelefone: string;
  clienteEmail: string;
  motoristaNome: string;
  motoristaCpf: string;
  motoristaCnh: string;
  motoristaCnhValidade: string;
  veiculoPlaca: string;
  veiculoChassi: string;
  veiculoRegistro: VehicleRegistration;
  certNumero: string;
  certEmitidoEm: string;
  certValidade: string;
  observacoes: string;
};

const toDraft = (s: Solicitacao): Draft => ({
  tipoServico: s.tipoServico,
  clienteNome: s.clienteNome,
  clienteDocumento: s.clienteDocumento ? formatCpfCnpj(s.clienteDocumento) : "",
  clienteTelefone: s.clienteTelefone,
  clienteEmail: s.clienteEmail ?? "",
  motoristaNome: s.motoristaNome ?? "",
  motoristaCpf: s.motoristaCpf ? formatCpfCnpj(s.motoristaCpf) : "",
  motoristaCnh: s.motoristaCnh ?? "",
  motoristaCnhValidade: s.motoristaCnhValidade ?? "",
  veiculoPlaca: s.veiculoPlaca ?? "",
  veiculoChassi: s.veiculoChassi ?? "",
  veiculoRegistro: s.veiculoRegistro,
  certNumero: s.certificadoAnterior?.numero ?? "",
  certEmitidoEm: s.certificadoAnterior?.emitidoEm ?? "",
  certValidade: s.certificadoAnterior?.validade ?? "",
  observacoes: s.observacoes ?? "",
});

/**
 * Review one website booking: the driver's documents side by side with the data
 * read from them (fields read automatically are flagged), editable before the
 * request becomes a service order.
 */
export function SolicitacaoDetailPage() {
  const { id = "" } = useParams();
  const { t } = useTranslation();
  const { has } = useSession();
  const { toast } = useToast();
  const navigate = useNavigate();
  const q = useAsync(() => getSolicitacao(id), [id]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<"save" | "convert" | "reject" | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [doc, setDoc] = useState<SolicitacaoDocumento | null>(null);

  useEffect(() => {
    if (q.data) {
      setDraft(toDraft(q.data));
      setDoc((d) => d ?? q.data!.documentos[0] ?? null);
    }
  }, [q.data]);

  if (q.error) return <p className="text-sm text-destructive">{t("common.loadError", { message: q.error.message })}</p>;
  const s = q.data;
  if (!s || !draft) return <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-muted/40" />;

  const editable = s.status === "nova" && has("os.create");
  const ocr = (field: string) => s.origem[field] === "ocr";
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const ocrRegistro = Object.keys(s.origem)
    .filter((k) => k.startsWith("veiculoRegistro.") && s.origem[k] === "ocr")
    .map((k) => t(`laudo.fields.${k.slice("veiculoRegistro.".length)}`));

  function payload(): UpdateSolicitacao {
    const d = draft!;
    const parsed = UpdateSolicitacao.safeParse({
      tipoServico: d.tipoServico,
      servicos: s!.servicos,
      agendadaPara: s!.agendadaPara,
      clienteNome: d.clienteNome,
      clienteDocumento: d.clienteDocumento,
      clienteTelefone: d.clienteTelefone,
      clienteEmail: d.clienteEmail,
      motoristaNome: d.motoristaNome,
      motoristaCpf: d.motoristaCpf,
      motoristaCnh: d.motoristaCnh,
      motoristaCnhValidade: d.motoristaCnhValidade,
      veiculoPlaca: d.veiculoPlaca,
      veiculoChassi: d.veiculoChassi,
      veiculoRegistro: d.veiculoRegistro,
      certificadoAnterior:
        d.certNumero || d.certEmitidoEm || d.certValidade
          ? { numero: d.certNumero || null, emitidoEm: d.certEmitidoEm || null, validade: d.certValidade || null }
          : null,
      observacoes: d.observacoes,
      origem: s!.origem,
    });
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? t("common.error"));
    return parsed.data;
  }

  async function run(kind: "save" | "convert" | "reject") {
    setBusy(kind);
    try {
      if (kind === "reject") {
        await recusarSolicitacao(id, motivo);
        toast(t("solicitacoes.detail.rejected"), "success");
        setRejecting(false);
        q.reload();
        return;
      }
      await updateSolicitacao(id, payload());
      if (kind === "save") {
        toast(t("solicitacoes.detail.saved"), "success");
        q.reload();
        return;
      }
      const os = await converterSolicitacao(id);
      toast(t("solicitacoes.detail.converted", { numero: fmtOsNumero(os.numero) }), "success");
      navigate(`/ordens-servico/${os.id}`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setBusy(null);
    }
  }

  const field = (key: keyof Draft, label: string, opts: { placeholder?: string; mono?: boolean } = {}) => (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {label}
        {ocr(key) && <OcrTag />}
      </label>
      <Input
        value={draft[key] as string}
        disabled={!editable}
        placeholder={opts.placeholder}
        className={cn("w-full", opts.mono && "font-mono", ocr(key) && "border-primary/40 bg-primary/5")}
        onChange={(e) => set({ [key]: e.target.value } as Partial<Draft>)}
      />
    </div>
  );

  return (
    <div className="animate-in space-y-6">
      <div className="space-y-3">
        <Link to="/pedidos-site" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          {t("solicitacoes.title")}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            {t("solicitacoes.detail.heading", { numero: s.numero })}
          </h1>
          <Badge variant={STATUS_VARIANT[s.status]}>{t(`solicitacoes.status.${s.status}`)}</Badge>
          {s.ordemServicoId && s.ordemServicoNumero != null && (
            <Link to={`/ordens-servico/${s.ordemServicoId}`}>
              <Badge variant="outline">OS {fmtOsNumero(s.ordemServicoNumero)} →</Badge>
            </Link>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          {t("solicitacoes.detail.booked", { when: fmtSlot(s.agendadaPara) })}
          {s.servicos.length > 0 && ` · ${s.servicos.join(", ")}`}
        </p>
        {s.motivoRecusa && <p className="text-sm text-destructive">{t("solicitacoes.detail.reason", { motivo: s.motivoRecusa })}</p>}
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <DocumentsPanel solicitacaoId={s.id} docs={s.documentos} current={doc} onPick={setDoc} />

        <div className="space-y-5">
          {Object.values(s.origem).includes("ocr") && (
            <p className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
              <ScanText className="mt-0.5 size-4 shrink-0 text-primary" />
              {t("solicitacoes.detail.ocrHint")}
            </p>
          )}

          <Card className="space-y-4 p-5">
            <h2 className="font-semibold">{t("solicitacoes.detail.client")}</h2>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("solicitacoes.fields.tipoServico")}</label>
              <Select
                value={draft.tipoServico}
                disabled={!editable}
                onChange={(e) => set({ tipoServico: ServiceType.parse(e.target.value) })}
              >
                {ServiceType.options.map((o) => (
                  <option key={o} value={o}>{SERVICE_TYPE_LABELS[o]}</option>
                ))}
              </Select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("clienteNome", t("solicitacoes.fields.clienteNome"))}
              {field("clienteDocumento", t("solicitacoes.fields.clienteDocumento"), { mono: true })}
              {field("clienteTelefone", t("solicitacoes.fields.clienteTelefone"), { mono: true })}
              {field("clienteEmail", t("solicitacoes.fields.clienteEmail"))}
            </div>
          </Card>

          <Card className="space-y-4 p-5">
            <h2 className="font-semibold">{t("solicitacoes.detail.driver")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("motoristaNome", t("solicitacoes.fields.motoristaNome"))}
              {field("motoristaCpf", t("solicitacoes.fields.motoristaCpf"), { mono: true })}
              {field("motoristaCnh", t("solicitacoes.fields.motoristaCnh"), { mono: true })}
              {field("motoristaCnhValidade", t("solicitacoes.fields.motoristaCnhValidade"), { placeholder: "dd/mm/aaaa" })}
            </div>
          </Card>

          <Card className="space-y-4 p-5">
            <h2 className="font-semibold">{t("solicitacoes.detail.vehicle")}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("veiculoPlaca", t("solicitacoes.fields.veiculoPlaca"), { mono: true })}
              {field("veiculoChassi", t("solicitacoes.fields.veiculoChassi"), { mono: true })}
            </div>
            {ocrRegistro.length > 0 && (
              <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <OcrTag /> {ocrRegistro.join(", ")}
              </p>
            )}
            <VehicleRegistrationFields
              value={draft.veiculoRegistro}
              readOnly={!editable}
              onChange={(veiculoRegistro) => set({ veiculoRegistro })}
            />
          </Card>

          <Card className="space-y-4 p-5">
            <h2 className="font-semibold">{t("solicitacoes.detail.previous")}</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {field("certNumero", t("solicitacoes.fields.certNumero"), { mono: true })}
              {field("certEmitidoEm", t("solicitacoes.fields.certEmitidoEm"), { placeholder: "dd/mm/aaaa" })}
              {field("certValidade", t("solicitacoes.fields.certValidade"), { placeholder: "dd/mm/aaaa" })}
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("solicitacoes.fields.observacoes")}</label>
              <Textarea value={draft.observacoes} disabled={!editable} onChange={(e) => set({ observacoes: e.target.value })} />
            </div>
          </Card>

          {editable && (
            <Card className="space-y-3 p-5">
              {rejecting ? (
                <>
                  <label className="text-sm font-medium">{t("solicitacoes.detail.rejectReason")}</label>
                  <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                  <div className="flex justify-end gap-2">
                    <Button variant="ghost" onClick={() => setRejecting(false)}>{t("common.cancel")}</Button>
                    <Button variant="destructive" disabled={!motivo.trim() || busy !== null} onClick={() => run("reject")}>
                      {t("solicitacoes.detail.reject")}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="ghost" onClick={() => setRejecting(true)}>{t("solicitacoes.detail.reject")}</Button>
                  <Button variant="outline" disabled={busy !== null} onClick={() => run("save")}>
                    {busy === "save" ? t("common.saving") : t("common.saveChanges")}
                  </Button>
                  <Button disabled={busy !== null} onClick={() => run("convert")} className="font-semibold">
                    {t("solicitacoes.detail.convert")}
                  </Button>
                </div>
              )}
              <p className="text-xs text-muted-foreground">{t("solicitacoes.detail.convertHint")}</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function OcrTag() {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
      <ScanText className="size-3" />
      {t("solicitacoes.ocrTag")}
    </span>
  );
}

/** Document list + inline viewer (images and PDFs, fetched with the session header). */
function DocumentsPanel({
  solicitacaoId,
  docs,
  current,
  onPick,
}: {
  solicitacaoId: string;
  docs: SolicitacaoDocumento[];
  current: SolicitacaoDocumento | null;
  onPick: (d: SolicitacaoDocumento) => void;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!current) return;
    let active = true;
    let objectUrl: string | null = null;
    setUrl(null);
    setFailed(false);
    fetchSolicitacaoDocumentoUrl(solicitacaoId, current.id)
      .then((u) => {
        if (!active) return URL.revokeObjectURL(u);
        objectUrl = u;
        setUrl(u);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [solicitacaoId, current]);

  return (
    <Card className="flex flex-col gap-3 p-4 xl:sticky xl:top-6 xl:self-start">
      <h2 className="font-semibold">{t("solicitacoes.detail.documents")}</h2>
      {docs.length === 0 && <p className="text-sm text-muted-foreground">{t("solicitacoes.detail.noDocs")}</p>}
      <div className="flex flex-wrap gap-2">
        {docs.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => onPick(d)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium",
              current?.id === d.id ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            <FileText className="size-3.5" />
            {DOCUMENTO_TIPO_LABELS[d.tipo]}
          </button>
        ))}
      </div>
      {current && (
        <div className="overflow-hidden rounded-lg border border-border bg-muted/30">
          {failed && <p className="p-6 text-center text-sm text-muted-foreground">{t("common.error")}</p>}
          {!url && !failed && <div className="h-[60vh] animate-pulse" />}
          {url && current.contentType === "application/pdf" && (
            <iframe title={current.nome} src={url} className="h-[70vh] w-full" />
          )}
          {url && current.contentType.startsWith("image/") && (
            <img src={url} alt={current.nome} className="max-h-[70vh] w-full object-contain" />
          )}
        </div>
      )}
      {url && current && (
        <a href={url} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 self-start text-xs text-muted-foreground hover:text-foreground">
          <ExternalLink className="size-3.5" />
          {current.nome}
        </a>
      )}
    </Card>
  );
}
