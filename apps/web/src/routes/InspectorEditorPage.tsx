import { SignatureCapture, SignatureView } from "@/components/SignatureCapture";
import { getInspectorSignature, setInspectorSignature, deleteInspectorSignature } from "@/lib/api";
import { Signature } from "lucide-react";
import type { SignatureDrawing } from "@inspev/schema";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, QrCode, ShieldOff, RefreshCw, CheckCircle2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { NewInspector, type EnrollmentTicket } from "@inspev/schema";
import {
  API_URL,
  ApiError,
  createEnrollment,
  createInspector,
  getInspector,
  revokeAccess,
  updateInspector,
} from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useFieldErrors } from "@/lib/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { FieldError } from "@/components/ui/field-error";
import { Switch } from "@/components/ui/switch";
import { AccessBadge } from "@/components/AccessBadge";
import { formatCpf } from "@/lib/utils";

function qrPayload(ticket: EnrollmentTicket): string {
  return JSON.stringify({ v: 1, url: ticket.url || API_URL, code: ticket.code });
}

export function InspectorEditorPage({ mode }: { mode: "create" | "edit" }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const loaded = useAsync(
    () => (mode === "edit" && id ? getInspector(id) : Promise.resolve(null)),
    [mode, id],
  );

  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [email, setEmail] = useState("");
  const [isResponsavelTecnico, setIsResponsavelTecnico] = useState(false);
  // Signature on file: loaded for an existing inspector; for a new one it's held
  // here and saved right after the inspector is created.
  const [signature, setSignature] = useState<SignatureDrawing | null>(null);
  const [signatureDirty, setSignatureDirty] = useState(false);
  const [capturing, setCapturing] = useState(false);
  useEffect(() => {
    if (mode === "edit" && id) void getInspectorSignature(id).then((s) => !signatureDirty && setSignature(s)).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, id]);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { errors, validate, clear, setFieldError } = useFieldErrors();

  const seeded = useRef(false);
  useEffect(() => {
    const ins = loaded.data;
    if (!ins || seeded.current) return;
    seeded.current = true;
    setName(ins.name);
    setCpf(formatCpf(ins.cpf));
    setEmail(ins.email ?? "");
    setIsResponsavelTecnico(ins.isResponsavelTecnico);
  }, [loaded.data]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const data = validate(NewInspector, {
      name: name.trim(),
      cpf: cpf.trim(),
      email: email.trim() || null,
      isResponsavelTecnico,
    });
    if (!data) return;

    setSaving(true);
    try {
      let inspectorId = id;
      if (mode === "edit" && id) {
        await updateInspector(id, data);
      } else {
        inspectorId = (await createInspector(data)).id;
      }
      if (signatureDirty && inspectorId) {
        if (signature) await setInspectorSignature(inspectorId, signature);
        else await deleteInspectorSignature(inspectorId);
      }
      navigate("/inspetores");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        if (/cpf/i.test(err.message)) setFieldError("cpf", err.message);
        else if (/e-?mail/i.test(err.message)) setFieldError("email", err.message);
        else setSubmitError(err.message);
      } else {
        setSubmitError(err instanceof Error ? err.message : t("inspectors.editor.saveError"));
      }
    } finally {
      setSaving(false);
    }
  }

  if (mode === "edit" && loaded.loading && !loaded.data) {
    return <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-muted/40" />;
  }
  if (mode === "edit" && loaded.error && !loaded.data) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-destructive">{t("inspectors.editor.loadError", { message: loaded.error.message })}</p>
        <Button variant="outline" onClick={() => navigate("/inspetores")}>
          <ArrowLeft />
          {t("common.back")}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="animate-in space-y-8 pb-24">
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="icon" aria-label={t("common.back")} onClick={() => navigate("/inspetores")}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {mode === "edit" ? t("inspectors.editor.editLabel") : t("inspectors.editor.newLabel")}
          </p>
          <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{name.trim() || t("inspectors.editor.unnamed")}</h1>
        </div>
      </div>

      <Card className="space-y-5 p-6">
        <div className="space-y-2">
          <Label htmlFor="name">{t("inspectors.name")}</Label>
          <Input
            id="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              clear("name");
            }}
            aria-invalid={!!errors.name}
            placeholder={t("inspectors.editor.namePlaceholder")}
            maxLength={200}
            autoFocus={mode === "create"}
          />
          <FieldError>{errors.name}</FieldError>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="cpf">{t("inspectors.cpf")}</Label>
            <Input
              id="cpf"
              value={cpf}
              onChange={(e) => {
                setCpf(e.target.value);
                clear("cpf");
              }}
              onBlur={() => setCpf((v) => (v.trim() ? formatCpf(v) : v))}
              aria-invalid={!!errors.cpf}
              placeholder="000.000.000-00"
              inputMode="numeric"
              maxLength={14}
            />
            {errors.cpf ? <FieldError>{errors.cpf}</FieldError> : <p className="text-xs text-muted-foreground">{t("inspectors.editor.cpfHint")}</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">{t("inspectors.email")}</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clear("email");
              }}
              aria-invalid={!!errors.email}
              placeholder={t("inspectors.editor.emailPlaceholder")}
              maxLength={320}
            />
            <FieldError>{errors.email}</FieldError>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-lg bg-muted/50 px-4 py-3">
          <div>
            <Label htmlFor="rt">{t("inspectors.technicalLead")}</Label>
            <p className="text-sm text-muted-foreground">{t("inspectors.editor.technicalLeadHint")}</p>
          </div>
          <Switch id="rt" checked={isResponsavelTecnico} onCheckedChange={setIsResponsavelTecnico} aria-label={t("inspectors.technicalLead")} />
        </div>
      </Card>

      <Card className="space-y-4 p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Signature className="size-[18px]" />
          </div>
          <div className="space-y-0.5">
            <h2 className="text-lg font-semibold leading-tight">{t("signature.onFileTitle")}</h2>
            <p className="text-sm text-muted-foreground">
              {isResponsavelTecnico ? t("signature.onFileHintRt") : t("signature.onFileHint")}
            </p>
          </div>
        </div>
        {capturing ? (
          <SignatureCapture
            confirmLabel={t("signature.useThis")}
            onCancel={() => setCapturing(false)}
            onConfirm={(d) => {
              setSignature(d);
              setSignatureDirty(true);
              setCapturing(false);
            }}
          />
        ) : signature ? (
          <div className="flex flex-wrap items-center gap-3">
            <SignatureView sig={signature} className="w-72" />
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCapturing(true)}>{t("signature.replace")}</Button>
              <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => { setSignature(null); setSignatureDirty(true); }}>
                {t("signature.remove")}
              </Button>
            </div>
            {signatureDirty && <p className="w-full text-xs text-atencao">{t("signature.unsaved")}</p>}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={() => setCapturing(true)}>
              <Signature className="size-4" />
              {t("signature.add")}
            </Button>
            {signatureDirty && <p className="text-xs text-atencao">{t("signature.unsaved")}</p>}
          </div>
        )}
      </Card>

      {mode === "edit" && id ? (
        <AccessPanel
          inspectorId={id}
          status={loaded.data?.accessStatus ?? "none"}
          deviceExpiresAt={loaded.data?.deviceExpiresAt ?? null}
          deviceLastSeenAt={loaded.data?.deviceLastSeenAt ?? null}
          devicePairedAt={loaded.data?.devicePairedAt ?? null}
          onChanged={loaded.reload}
        />
      ) : (
        <Card className="p-6 text-sm text-muted-foreground">{t("inspectors.editor.saveToUnlockQr")}</Card>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:flex-nowrap sm:gap-4 sm:px-5">
          <p className="text-sm text-destructive">{submitError}</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" variant="ghost" onClick={() => navigate("/inspetores")}>{t("common.cancel")}</Button>
            <Button type="submit" disabled={saving}>
              {saving ? t("common.saving") : mode === "edit" ? t("common.saveChanges") : t("inspectors.editor.submitCreate")}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

const fmtDateTime = (d: Date) => d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function AccessPanel({
  inspectorId,
  status,
  deviceExpiresAt,
  deviceLastSeenAt,
  devicePairedAt,
  onChanged,
}: {
  inspectorId: string;
  status: "none" | "pending" | "active" | "revoked";
  deviceExpiresAt: Date | null;
  deviceLastSeenAt: Date | null;
  devicePairedAt: Date | null;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const [ticket, setTicket] = useState<EnrollmentTicket | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pairedMs = devicePairedAt?.getTime() ?? null;
  const pairingBaseline = useRef<number | null>(null);
  const paired = !!ticket && pairedMs != null && pairedMs !== pairingBaseline.current;
  const awaitingScan = !!ticket && !paired;

  const onChangedRef = useRef(onChanged);
  onChangedRef.current = onChanged;
  useEffect(() => {
    if (!awaitingScan) return;
    const timer = setInterval(() => onChangedRef.current(), 2000);
    return () => clearInterval(timer);
  }, [awaitingScan]);

  async function handleGenerate() {
    setError(null);
    setWorking(true);
    try {
      pairingBaseline.current = pairedMs;
      setTicket(await createEnrollment(inspectorId));
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("inspectors.editor.generateQrError"));
    } finally {
      setWorking(false);
    }
  }

  async function handleRevoke() {
    if (!confirm(t("inspectors.editor.revokeConfirm"))) return;
    setError(null);
    setWorking(true);
    try {
      await revokeAccess(inspectorId);
      setTicket(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("inspectors.editor.revokeError"));
    } finally {
      setWorking(false);
    }
  }

  const canRevoke = status === "active" || status === "pending";

  return (
    <Card className="space-y-5 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">{t("inspectors.editor.accessTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("inspectors.editor.accessSubtitle")}</p>
        </div>
        <AccessBadge status={status} />
      </div>

      {status === "active" && !awaitingScan && (
        <p className="text-sm text-muted-foreground">
          {t("inspectors.editor.devicePaired")}
          {deviceLastSeenAt ? ` · ${t("inspectors.editor.lastSeen", { date: fmtDateTime(deviceLastSeenAt) })}` : ""}
          {deviceExpiresAt ? ` · ${t("inspectors.editor.expiresAt", { date: fmtDateTime(deviceExpiresAt) })}` : ""}.
        </p>
      )}

      {paired && (
        <div className="flex items-center gap-3 rounded-lg border border-conforme/40 bg-conforme/10 p-4 text-sm text-conforme">
          <CheckCircle2 className="shrink-0" />
          <span><strong>{t("inspectors.editor.pairedSuccessTitle")}</strong> {t("inspectors.editor.pairedSuccessBody")}</span>
        </div>
      )}

      {awaitingScan && ticket && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-border/70 bg-muted/30 p-5">
          <div className="rounded-lg bg-white p-3">
            <QRCodeSVG value={qrPayload(ticket)} size={196} />
          </div>
          <p className="text-center text-xs text-muted-foreground">
            {status === "active" ? t("inspectors.editor.repairingNotice") : t("inspectors.editor.awaitingScan")}
          </p>
          <p className="text-center text-sm text-muted-foreground">
            {t("inspectors.editor.scanInstructions", { date: fmtDateTime(ticket.expiresAt) })}
            <br />
            {t("inspectors.editor.pointsTo", { url: ticket.url || API_URL })}
            {!ticket.url && (
              <>
                <br />
                <span className="text-atencao">{t("inspectors.editor.missingApiUrlWarning")}</span>
              </>
            )}
          </p>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={working} onClick={handleGenerate}>
          {status === "active" || status === "pending" ? <RefreshCw /> : <QrCode />}
          {status === "active" ? t("inspectors.editor.rePairButton") : ticket ? t("inspectors.editor.generateAnotherButton") : t("inspectors.generateQr")}
        </Button>
        {canRevoke && (
          <Button type="button" variant="ghost" className="text-muted-foreground hover:text-destructive" disabled={working} onClick={handleRevoke}>
            <ShieldOff />
            {t("inspectors.revokeAccess")}
          </Button>
        )}
      </div>
    </Card>
  );
}
