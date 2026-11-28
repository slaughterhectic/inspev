import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  Download,
  ExternalLink,
  FileText,
  Keyboard,
  MessageCircle,
  Pencil,
  Phone,
  ScanText,
  XCircle,
} from "lucide-react";
import {
  DOCUMENTO_TIPO_LABELS,
  SERVICE_TYPE_LABELS,
  ServiceType,
  UpdateSolicitacao,
  isValidCpf,
  isValidCpfCnpj,
  type DocumentoTipo,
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
import { useLiveUpdates } from "@/lib/live";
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
import { STATUS_VARIANT } from "@/routes/SolicitacoesPage";

const TZ = "America/Sao_Paulo";
const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, ...o }).format(d);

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

/** Draft keys → the `origem` keys the website records for them. */
const ORIGEM_KEY: Partial<Record<keyof Draft, string>> = {
  certNumero: "certificadoAnterior.numero",
  certEmitidoEm: "certificadoAnterior.emitidoEm",
  certValidade: "certificadoAnterior.validade",
};
const origemKey = (k: string) => ORIGEM_KEY[k as keyof Draft] ?? k;

const REG_FIELDS: { key: keyof VehicleRegistration; unit?: string }[] = [
  { key: "renavam" },
  { key: "marcaModelo" },
  { key: "anoFabricacao" },
  { key: "anoModelo" },
  { key: "especieTipo" },
  { key: "carroceria" },
  { key: "cor" },
  { key: "combustivel" },
  { key: "potenciaCilindrada" },
  { key: "qtdEixos" },
  { key: "qtdRodas" },
  { key: "numLugares" },
  { key: "taraKg", unit: "kg" },
  { key: "pbtKg", unit: "kg" },
  { key: "cmtKg", unit: "kg" },
];

/** Which documents reception should expect for the service booked. */
function expectedDocs(tipo: Solicitacao["tipoServico"]): DocumentoTipo[] {
  return tipo === "civ" || tipo === "cipp"
    ? ["crlv", "cnh", "certificado_anterior", "descontaminacao", "cronotacografo"]
    : ["crlv", "cnh"];
}

/** dd/mm/aaaa → Date (noon, to dodge timezone edges), or null. */
function parseBrDate(s: string | null | undefined): Date | null {
  const m = s?.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? new Date(`${m[3]}-${m[2]}-${m[1]}T12:00:00`) : null;
}

type Check = { level: "ok" | "warn" | "bad"; text: string };

/**
 * Review one website booking. Read-only by default (a clean record with each
 * value's provenance), switchable to edit; a verification panel lists what is
 * missing or suspicious before the request becomes a service order.
 */
export function SolicitacaoDetailPage() {
  const { id = "" } = useParams();
  const { t } = useTranslation();
  const { has } = useSession();
  const { toast } = useToast();
  const navigate = useNavigate();
  const q = useAsync(() => getSolicitacao(id), [id]);
  useLiveUpdates(q.reload, ["solicitacoes"]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<"save" | "convert" | "reject" | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [doc, setDoc] = useState<SolicitacaoDocumento | null>(null);

  useEffect(() => {
    if (!q.data) return;
    if (!editing) setDraft(toDraft(q.data));
    setDoc((d) => (d && q.data!.documentos.some((x) => x.id === d.id) ? d : (q.data!.documentos[0] ?? null)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);

  const s = q.data;
  const checks = useMemo(() => (s && draft ? verify(s, draft, t) : []), [s, draft, t]);

  if (q.error) return <p className="text-sm text-destructive">{t("common.loadError", { message: q.error.message })}</p>;
  if (!s || !draft) return <div className="h-[70vh] animate-pulse rounded-xl border border-border/70 bg-muted/40" />;

  const canAct = s.status === "nova" && has("os.create");
  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const origin = (k: string) => s.origem[origemKey(k)];
  const counts = countOrigins(s);
  const docOk = isValidCpfCnpj(draft.clienteDocumento);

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
      if (editing) await updateSolicitacao(id, payload());
      if (kind === "save") {
        toast(t("solicitacoes.detail.saved"), "success");
        setEditing(false);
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

  // ---- field renderers: read-only record or input, with provenance ----
  const field = (key: keyof Draft, label: string, opts: { mono?: boolean; wide?: boolean; placeholder?: string } = {}) => {
    const value = draft[key] as string;
    const o = origin(key);
    return (
      <div className={cn("min-w-0 space-y-1", opts.wide && "sm:col-span-2")}>
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          {label}
          {o && <Provenance kind={o} />}
        </div>
        {editing ? (
          <Input
            value={value}
            placeholder={opts.placeholder}
            className={cn("w-full", opts.mono && "font-mono", o === "ocr" && "border-primary/40 bg-primary/5")}
            onChange={(e) => set({ [key]: e.target.value } as Partial<Draft>)}
          />
        ) : (
          <Value value={value} mono={opts.mono} />
        )}
      </div>
    );
  };

  const when = s.agendadaPara;
  const phoneDigits = s.clienteTelefone.replace(/\D/g, "");
  const waPhone = phoneDigits.startsWith("55") ? phoneDigits : `55${phoneDigits}`;
  const waText = t("solicitacoes.detail.waText", {
    nome: s.clienteNome.split(" ")[0],
    numero: s.numero,
    when: `${fmt(when, { weekday: "long", day: "2-digit", month: "2-digit" })} ${fmt(when, { hour: "2-digit", minute: "2-digit" })}`,
  });

  return (
    <div className="animate-in space-y-6">
      {/* ---------- header ---------- */}
      <div className="space-y-4">
        <Link to="/pedidos-site" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" />
          {t("solicitacoes.title")}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {t("solicitacoes.detail.heading", { numero: s.numero })}
              </h1>
              <Badge variant={STATUS_VARIANT[s.status]}>{t(`solicitacoes.status.${s.status}`)}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              {t("solicitacoes.detail.received", {
                when: `${fmt(s.createdAt, { day: "2-digit", month: "2-digit" })} ${fmt(s.createdAt, { hour: "2-digit", minute: "2-digit" })}`,
              })}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`https://wa.me/${waPhone}?text=${encodeURIComponent(waText)}`} target="_blank" rel="noopener">
              <Button variant="outline" size="sm" className="gap-1.5 font-semibold">
                <MessageCircle className="size-4" />
                WhatsApp
              </Button>
            </a>
            <a href={`tel:+${waPhone}`}>
              <Button variant="outline" size="sm" className="gap-1.5 font-semibold">
                <Phone className="size-4" />
                {t("solicitacoes.detail.call")}
              </Button>
            </a>
            {s.ordemServicoId && s.ordemServicoNumero != null && (
              <Link to={`/ordens-servico/${s.ordemServicoId}`}>
                <Button size="sm" className="gap-1.5 font-semibold">
                  {t("solicitacoes.detail.openOs", { os: fmtOsNumero(s.ordemServicoNumero) })}
                  <ArrowRight className="size-4" />
                </Button>
              </Link>
            )}
          </div>
        </div>

        {/* summary strip */}
        <Card className="grid divide-y divide-border/70 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          <div className="flex items-center gap-4 p-4">
            <div className="flex w-16 shrink-0 flex-col items-center overflow-hidden rounded-lg border border-border bg-background">
              <span className="w-full bg-primary py-0.5 text-center text-[10px] font-bold uppercase tracking-wider text-primary-foreground">
                {fmt(when, { month: "short" }).replace(".", "")}
              </span>
              <span className="pt-1 text-2xl font-bold leading-none tabular-nums">{fmt(when, { day: "2-digit" })}</span>
              <span className="pb-1.5 text-[11px] uppercase text-muted-foreground">{fmt(when, { weekday: "short" }).replace(".", "")}</span>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-muted-foreground">{t("solicitacoes.detail.appointment")}</div>
              <div className="text-2xl font-semibold tabular-nums">{fmt(when, { hour: "2-digit", minute: "2-digit" })}</div>
              <div className="text-xs text-muted-foreground">{t("solicitacoes.detail.brasilia")}</div>
            </div>
          </div>
          <div className="flex min-w-0 flex-col justify-center gap-2 p-4">
            <div className="text-xs font-medium text-muted-foreground">{t("solicitacoes.detail.vehicle")}</div>
            {s.veiculoPlaca ? <PlateBadge plate={s.veiculoPlaca} /> : <span className="font-mono text-sm">{s.veiculoChassi}</span>}
            <div className="truncate text-sm text-muted-foreground">{s.veiculoRegistro.marcaModelo ?? "—"}</div>
          </div>
          <div className="flex min-w-0 flex-col justify-center gap-0.5 p-4">
            <div className="text-xs font-medium text-muted-foreground">{t("solicitacoes.detail.client")}</div>
            <div className="truncate font-semibold">{s.clienteNome}</div>
            <div className="font-mono text-sm text-muted-foreground">
              {s.clienteDocumento ? formatCpfCnpj(s.clienteDocumento) : t("solicitacoes.detail.noDocument")}
            </div>
          </div>
          <div className="flex min-w-0 flex-col justify-center gap-0.5 p-4">
            <div className="text-xs font-medium text-muted-foreground">{t("solicitacoes.fields.tipoServico")}</div>
            <div className="font-semibold">{SERVICE_TYPE_LABELS[s.tipoServico]}</div>
            {s.servicos.length > 0 && <div className="truncate text-sm text-muted-foreground">{s.servicos.join(" · ")}</div>}
          </div>
        </Card>

        {s.status === "convertida" && s.ordemServicoNumero != null && (
          <Banner tone="ok" icon={<CheckCircle2 className="size-5" />}>
            {t("solicitacoes.detail.convertedBanner", {
              os: fmtOsNumero(s.ordemServicoNumero),
              when: `${fmt(s.updatedAt, { day: "2-digit", month: "2-digit" })} ${fmt(s.updatedAt, { hour: "2-digit", minute: "2-digit" })}`,
            })}
          </Banner>
        )}
        {s.status === "recusada" && (
          <Banner tone="bad" icon={<XCircle className="size-5" />}>
            {t("solicitacoes.detail.reason", { motivo: s.motivoRecusa ?? "—" })}
          </Banner>
        )}
      </div>

      {/* ---------- body ---------- */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <DocumentsPanel solicitacao={s} current={doc} onPick={setDoc} />

        <div className="space-y-5">
          {/* verification */}
          <Card className="space-y-4 p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold">{t("solicitacoes.detail.verification")}</h2>
              <span className="text-xs text-muted-foreground">{t("solicitacoes.detail.fieldsTotal", { count: counts.total })}</span>
            </div>
            <OriginBar counts={counts} />
            <ul className="space-y-2">
              {checks.map((c, i) => (
                <li key={i} className="flex items-start gap-2.5 text-sm">
                  {c.level === "ok" ? (
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-conforme" />
                  ) : c.level === "warn" ? (
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-atencao" />
                  ) : (
                    <XCircle className="mt-0.5 size-4 shrink-0 text-nao-conforme" />
                  )}
                  <span className={cn(c.level === "ok" && "text-muted-foreground")}>{c.text}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Section
            title={t("solicitacoes.detail.client")}
            action={
              canAct && !editing ? (
                <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
                  <Pencil className="size-3.5" />
                  {t("common.edit")}
                </Button>
              ) : null
            }
          >
            <div className="space-y-1 sm:col-span-2">
              <div className="text-xs font-medium text-muted-foreground">{t("solicitacoes.fields.tipoServico")}</div>
              {editing ? (
                <Select value={draft.tipoServico} onChange={(e) => set({ tipoServico: ServiceType.parse(e.target.value) })}>
                  {ServiceType.options.map((o) => (
                    <option key={o} value={o}>{SERVICE_TYPE_LABELS[o]}</option>
                  ))}
                </Select>
              ) : (
                <Value value={SERVICE_TYPE_LABELS[draft.tipoServico]} />
              )}
            </div>
            {field("clienteNome", t("solicitacoes.fields.clienteNome"), { wide: true })}
            {field("clienteDocumento", t("solicitacoes.fields.clienteDocumento"), { mono: true })}
            {field("clienteTelefone", t("solicitacoes.fields.clienteTelefone"), { mono: true })}
            {field("clienteEmail", t("solicitacoes.fields.clienteEmail"), { wide: true })}
          </Section>

          <Section title={t("solicitacoes.detail.driver")}>
            {field("motoristaNome", t("solicitacoes.fields.motoristaNome"), { wide: true })}
            {field("motoristaCpf", t("solicitacoes.fields.motoristaCpf"), { mono: true })}
            {field("motoristaCnh", t("solicitacoes.fields.motoristaCnh"), { mono: true })}
            {field("motoristaCnhValidade", t("solicitacoes.fields.motoristaCnhValidade"), { placeholder: "dd/mm/aaaa" })}
          </Section>

          <Section title={t("solicitacoes.detail.vehicle")}>
            {field("veiculoPlaca", t("solicitacoes.fields.veiculoPlaca"), { mono: true })}
            {field("veiculoChassi", t("solicitacoes.fields.veiculoChassi"), { mono: true })}
            {editing ? (
              <div className="sm:col-span-2">
                <VehicleRegistrationFields value={draft.veiculoRegistro} onChange={(veiculoRegistro) => set({ veiculoRegistro })} />
              </div>
            ) : (
              REG_FIELDS.map(({ key, unit }) => {
                const v = draft.veiculoRegistro[key];
                const o = s.origem[`veiculoRegistro.${key}`];
                return (
                  <div key={key} className={cn("min-w-0 space-y-1", key === "marcaModelo" && "sm:col-span-2")}>
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                      {t(`laudo.fields.${key}`)}
                      {o && <Provenance kind={o} />}
                    </div>
                    <Value
                      value={v == null || v === "" ? "" : unit && typeof v === "number" ? `${v.toLocaleString("pt-BR")} ${unit}` : String(v)}
                      mono={key === "renavam"}
                    />
                  </div>
                );
              })
            )}
          </Section>

          <Section title={t("solicitacoes.detail.previous")}>
            {field("certNumero", t("solicitacoes.fields.certNumero"), { mono: true, wide: true })}
            {field("certEmitidoEm", t("solicitacoes.fields.certEmitidoEm"), { placeholder: "dd/mm/aaaa" })}
            {field("certValidade", t("solicitacoes.fields.certValidade"), { placeholder: "dd/mm/aaaa" })}
            <div className="space-y-1 sm:col-span-2">
              <div className="text-xs font-medium text-muted-foreground">{t("solicitacoes.fields.observacoes")}</div>
              {editing ? (
                <Textarea value={draft.observacoes} onChange={(e) => set({ observacoes: e.target.value })} />
              ) : (
                <Value value={draft.observacoes} multiline />
              )}
            </div>
          </Section>
        </div>
      </div>

      {/* ---------- sticky decision bar ---------- */}
      {canAct && (
        <div className="sticky bottom-4 z-20">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card/95 px-4 py-3 shadow-[0_12px_40px_-12px_rgba(0,0,0,0.6)] backdrop-blur">
            {rejecting ? (
              <>
                <Input
                  autoFocus
                  value={motivo}
                  placeholder={t("solicitacoes.detail.rejectReason")}
                  onChange={(e) => setMotivo(e.target.value)}
                  className="min-w-0 flex-1"
                />
                <Button variant="ghost" onClick={() => setRejecting(false)}>{t("common.cancel")}</Button>
                <Button variant="destructive" disabled={!motivo.trim() || busy !== null} onClick={() => run("reject")}>
                  {t("solicitacoes.detail.reject")}
                </Button>
              </>
            ) : (
              <>
                <div className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                  {docOk ? (
                    <CheckCircle2 className="size-4 shrink-0 text-conforme" />
                  ) : (
                    <AlertTriangle className="size-4 shrink-0 text-atencao" />
                  )}
                  <span className="truncate text-muted-foreground">
                    {docOk ? t("solicitacoes.detail.willOpen") : t("solicitacoes.detail.willDraft")}
                  </span>
                </div>
                <Button variant="ghost" onClick={() => setRejecting(true)}>{t("solicitacoes.detail.reject")}</Button>
                {editing && (
                  <Button variant="outline" disabled={busy !== null} onClick={() => run("save")}>
                    {busy === "save" ? t("common.saving") : t("common.saveChanges")}
                  </Button>
                )}
                <Button disabled={busy !== null} onClick={() => run("convert")} className="gap-1.5 font-semibold">
                  {t("solicitacoes.detail.convert")}
                  <ArrowRight className="size-4" />
                </Button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- verification ----------

function countOrigins(s: Solicitacao) {
  const filled: string[] = [];
  const push = (k: string, v: unknown) => v != null && v !== "" && filled.push(k);
  for (const k of [
    "clienteNome", "clienteDocumento", "clienteTelefone", "clienteEmail", "motoristaNome", "motoristaCpf",
    "motoristaCnh", "motoristaCnhValidade", "veiculoPlaca", "veiculoChassi",
  ] as const) push(k, s[k]);
  for (const [k, v] of Object.entries(s.veiculoRegistro)) push(`veiculoRegistro.${k}`, v);
  for (const [k, v] of Object.entries(s.certificadoAnterior ?? {})) push(`certificadoAnterior.${k}`, v);
  const ocr = filled.filter((k) => s.origem[k] === "ocr").length;
  const total = REG_FIELDS.length + 13;
  return { ocr, manual: filled.length - ocr, empty: Math.max(0, total - filled.length), total };
}

function verify(s: Solicitacao, d: Draft, t: TFunction): Check[] {
  const out: Check[] = [];
  const sent = new Set(s.documentos.map((x) => x.tipo));
  const missing = expectedDocs(d.tipoServico).filter((x) => !sent.has(x));
  out.push(
    missing.length
      ? { level: "warn", text: t("solicitacoes.check.docsMissing", { docs: missing.map((x) => DOCUMENTO_TIPO_LABELS[x]).join(", ") }) }
      : { level: "ok", text: t("solicitacoes.check.docsOk") },
  );
  if (!d.clienteDocumento.trim()) out.push({ level: "warn", text: t("solicitacoes.check.noClientDoc") });
  else if (!isValidCpfCnpj(d.clienteDocumento)) out.push({ level: "bad", text: t("solicitacoes.check.badClientDoc") });
  else out.push({ level: "ok", text: t("solicitacoes.check.clientDocOk") });
  if (d.motoristaCpf.trim() && !isValidCpf(d.motoristaCpf.replace(/\D/g, ""))) out.push({ level: "bad", text: t("solicitacoes.check.badDriverCpf") });
  const cnh = parseBrDate(d.motoristaCnhValidade);
  if (cnh && cnh < s.agendadaPara) out.push({ level: "bad", text: t("solicitacoes.check.cnhExpired", { date: d.motoristaCnhValidade }) });
  else if (sent.has("cnh") && !d.motoristaNome.trim()) out.push({ level: "warn", text: t("solicitacoes.check.cnhUnread") });
  const cert = parseBrDate(d.certValidade);
  if (cert) {
    out.push(
      cert < s.agendadaPara
        ? { level: "warn", text: t("solicitacoes.check.certExpired", { date: d.certValidade }) }
        : { level: "ok", text: t("solicitacoes.check.certValid", { date: d.certValidade }) },
    );
  }
  if (!d.veiculoRegistro.renavam) out.push({ level: "warn", text: t("solicitacoes.check.noRenavam") });
  const ordered = { bad: 0, warn: 1, ok: 2 } as const;
  return out.sort((a, b) => ordered[a.level] - ordered[b.level]);
}

// ---------- small pieces ----------

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">{children}</div>
    </Card>
  );
}

function Value({ value, mono, multiline }: { value: string; mono?: boolean; multiline?: boolean }) {
  const { t } = useTranslation();
  if (!value?.trim()) return <div className="text-sm italic text-muted-foreground/70">{t("solicitacoes.detail.notInformed")}</div>;
  return (
    <div className={cn("text-[15px] font-medium", mono && "font-mono tracking-wide", multiline ? "whitespace-pre-wrap" : "truncate")} title={value}>
      {value}
    </div>
  );
}

function Provenance({ kind }: { kind: "ocr" | "manual" }) {
  const { t } = useTranslation();
  return kind === "ocr" ? (
    <span className="inline-flex items-center gap-1 rounded bg-primary/12 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-primary" title={t("solicitacoes.detail.ocrTitle")}>
      <ScanText className="size-3" />
      {t("solicitacoes.ocrTag")}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted-foreground" title={t("solicitacoes.detail.manualTitle")}>
      <Keyboard className="size-3" />
      {t("solicitacoes.manualTag")}
    </span>
  );
}

function OriginBar({ counts }: { counts: { ocr: number; manual: number; empty: number; total: number } }) {
  const { t } = useTranslation();
  const pct = (n: number) => `${(n / counts.total) * 100}%`;
  return (
    <div className="space-y-2">
      <div className="flex h-2 overflow-hidden rounded-full bg-foreground/10">
        <div className="bg-primary" style={{ width: pct(counts.ocr) }} />
        <div className="bg-muted-foreground/50" style={{ width: pct(counts.manual) }} />
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-primary" />{t("solicitacoes.detail.legendOcr", { count: counts.ocr })}</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full bg-muted-foreground/50" />{t("solicitacoes.detail.legendManual", { count: counts.manual })}</span>
        <span className="inline-flex items-center gap-1.5"><i className="size-2 rounded-full border border-muted-foreground/40" />{t("solicitacoes.detail.legendEmpty", { count: counts.empty })}</span>
      </div>
    </div>
  );
}

/** A plate drawn like the Mercosul plate (blue band, BRASIL), so it reads at a glance. */
function PlateBadge({ plate }: { plate: string }) {
  return (
    <div className="inline-flex w-fit flex-col overflow-hidden rounded-md border-2 border-neutral-800 bg-white text-neutral-900 shadow-sm">
      <span className="bg-[#003399] px-2 text-center text-[8px] font-bold uppercase leading-[12px] tracking-[0.2em] text-white">Brasil</span>
      <span className="px-3 py-0.5 font-mono text-lg font-bold tracking-[0.12em]">{plate}</span>
    </div>
  );
}

function Banner({ tone, icon, children }: { tone: "ok" | "bad"; icon: ReactNode; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl border px-4 py-3 text-sm",
        tone === "ok" ? "border-conforme/30 bg-conforme/10 text-conforme" : "border-nao-conforme/30 bg-nao-conforme/10 text-nao-conforme",
      )}
    >
      {icon}
      <span className="font-medium">{children}</span>
    </div>
  );
}

/** Expected-documents checklist + inline viewer (images and PDFs fetched with the session header). */
function DocumentsPanel({
  solicitacao,
  current,
  onPick,
}: {
  solicitacao: Solicitacao;
  current: SolicitacaoDocumento | null;
  onPick: (d: SolicitacaoDocumento) => void;
}) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const docs = solicitacao.documentos;
  const expected = expectedDocs(solicitacao.tipoServico);
  const extra = docs.filter((d) => !expected.includes(d.tipo));

  useEffect(() => {
    if (!current) return;
    let active = true;
    let objectUrl: string | null = null;
    setUrl(null);
    setFailed(false);
    fetchSolicitacaoDocumentoUrl(solicitacao.id, current.id)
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
  }, [solicitacao.id, current]);

  const row = (tipo: DocumentoTipo, d: SolicitacaoDocumento | undefined, key: string) => (
    <button
      key={key}
      type="button"
      disabled={!d}
      onClick={() => d && onPick(d)}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors",
        d && current?.id === d.id && "bg-primary/12 text-foreground",
        d && current?.id !== d.id && "hover:bg-accent",
        !d && "cursor-default text-muted-foreground",
      )}
    >
      {d ? <FileText className="size-4 shrink-0 text-primary" /> : <CircleDashed className="size-4 shrink-0 opacity-60" />}
      <span className="min-w-0 flex-1 truncate font-medium">{DOCUMENTO_TIPO_LABELS[tipo]}</span>
      <span className="shrink-0 text-xs">
        {d ? `${(d.tamanho / 1024).toFixed(0)} KB` : t("solicitacoes.detail.notSent")}
      </span>
    </button>
  );

  return (
    <Card className="flex flex-col overflow-hidden xl:sticky xl:top-6 xl:max-h-[calc(100vh-3rem)] xl:self-start">
      <div className="border-b border-border/70 p-3">
        <div className="px-2 pb-2 pt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("solicitacoes.detail.documents")} · {docs.length}/{expected.length}
        </div>
        <div className="space-y-0.5">
          {expected.map((tipo) => row(tipo, docs.find((d) => d.tipo === tipo), tipo))}
          {extra.map((d) => row(d.tipo, d, d.id))}
        </div>
      </div>
      {current ? (
        <>
          <div className="relative min-h-[420px] flex-1 bg-muted/30 xl:min-h-0">
            {failed && <p className="p-8 text-center text-sm text-muted-foreground">{t("solicitacoes.detail.docUnavailable")}</p>}
            {!url && !failed && <div className="absolute inset-0 animate-pulse bg-muted/40" />}
            {url && current.contentType === "application/pdf" && (
              <iframe title={current.nome} src={`${url}#view=FitH&toolbar=0`} className="h-[62vh] w-full xl:h-[calc(100vh-20rem)]" />
            )}
            {url && current.contentType.startsWith("image/") && (
              <img src={url} alt={current.nome} className="h-[62vh] w-full object-contain xl:h-[calc(100vh-20rem)]" />
            )}
          </div>
          {url && (
            <div className="flex items-center gap-2 border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
              <span className="min-w-0 flex-1 truncate">{current.nome}</span>
              <a href={url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 hover:text-foreground">
                <ExternalLink className="size-3.5" />
                {t("solicitacoes.detail.openDoc")}
              </a>
              <a href={url} download={current.nome} className="inline-flex items-center gap-1 hover:text-foreground">
                <Download className="size-3.5" />
                {t("common.download")}
              </a>
            </div>
          )}
        </>
      ) : (
        <p className="p-8 text-center text-sm text-muted-foreground">{t("solicitacoes.detail.noDocs")}</p>
      )}
    </Card>
  );
}
