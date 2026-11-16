import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, QrCode, ShieldOff, RefreshCw, CheckCircle2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { NewInspector, type EnrollmentTicket } from "@inspec/schema";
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
import { AccessBadge } from "@/components/AccessBadge";
import { formatCpf } from "@/lib/utils";

/** Builds the JSON the QR carries: API base + single-use pairing code. */
function qrPayload(ticket: EnrollmentTicket): string {
  return JSON.stringify({ v: 1, url: ticket.url || API_URL, code: ticket.code });
}

export function InspectorEditorPage({ mode }: { mode: "create" | "edit" }) {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const loaded = useAsync(
    () => (mode === "edit" && id ? getInspector(id) : Promise.resolve(null)),
    [mode, id],
  );

  const [name, setName] = useState("");
  const [cpf, setCpf] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { errors, validate, clear, setFieldError } = useFieldErrors();

  // Seed the fields once when the inspector first loads. A later background
  // reload (after generating/revoking a QR) refreshes the access status but must
  // not clobber whatever the user has typed in the meantime.
  const seeded = useRef(false);
  useEffect(() => {
    const ins = loaded.data;
    if (!ins || seeded.current) return;
    seeded.current = true;
    setName(ins.name);
    setCpf(formatCpf(ins.cpf));
    setEmail(ins.email ?? "");
  }, [loaded.data]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitError(null);

    const data = validate(NewInspector, {
      name: name.trim(),
      cpf: cpf.trim(),
      email: email.trim() || null,
    });
    if (!data) return; // field-level errors are now shown inline

    setSaving(true);
    try {
      if (mode === "edit" && id) {
        await updateInspector(id, data);
      } else {
        await createInspector(data);
      }
      navigate("/inspetores");
    } catch (err) {
      // A duplicate (409) belongs on the offending field; anything else is a
      // general submit failure shown in the footer.
      if (err instanceof ApiError && err.status === 409) {
        if (/cpf/i.test(err.message)) setFieldError("cpf", err.message);
        else if (/e-?mail/i.test(err.message)) setFieldError("email", err.message);
        else setSubmitError(err.message);
      } else {
        setSubmitError(err instanceof Error ? err.message : "Falha ao salvar.");
      }
    } finally {
      setSaving(false);
    }
  }

  // Only the first load shows the skeleton; a background reload (e.g. after
  // generating a QR) keeps the form — and the AccessPanel's QR — mounted.
  if (mode === "edit" && loaded.loading && !loaded.data) {
    return <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-muted/40" />;
  }
  if (mode === "edit" && loaded.error && !loaded.data) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-destructive">Não foi possível carregar: {loaded.error.message}</p>
        <Button variant="outline" onClick={() => navigate("/inspetores")}>
          <ArrowLeft />
          Voltar
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="animate-in space-y-8 pb-24">
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="icon" aria-label="Voltar" onClick={() => navigate("/inspetores")}>
          <ArrowLeft />
        </Button>
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {mode === "edit" ? "Editar" : "Novo"}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight">{name.trim() || "Inspetor sem nome"}</h1>
        </div>
      </div>

      <Card className="space-y-5 p-6">
        <div className="space-y-2">
          <Label htmlFor="name">Nome</Label>
          <Input
            id="name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              clear("name");
            }}
            aria-invalid={!!errors.name}
            placeholder="Ex.: Maria Souza"
            maxLength={200}
            autoFocus={mode === "create"}
          />
          <FieldError>{errors.name}</FieldError>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="cpf">CPF</Label>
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
            {errors.cpf ? (
              <FieldError>{errors.cpf}</FieldError>
            ) : (
              <p className="text-xs text-muted-foreground">Identifica o inspetor e evita cadastro duplicado.</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">E-mail</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clear("email");
              }}
              aria-invalid={!!errors.email}
              placeholder="Opcional — maria.souza@empresa.com.br"
              maxLength={320}
            />
            <FieldError>{errors.email}</FieldError>
          </div>
        </div>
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
        <Card className="p-6 text-sm text-muted-foreground">
          Salve o cadastro para liberar o acesso ao app via QR Code.
        </Card>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3">
          <p className="text-sm text-destructive">{submitError}</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" variant="ghost" onClick={() => navigate("/inspetores")}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando…" : mode === "edit" ? "Salvar alterações" : "Cadastrar inspetor"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

const fmtDateTime = (d: Date) =>
  d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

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
  const [ticket, setTicket] = useState<EnrollmentTicket | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The pairing in effect when the current QR was generated. A re-pair keeps the
  // status "active" the whole time (the old token stays valid until the new code
  // is redeemed), so status alone can't tell "old device still paired" from "new
  // QR just scanned" — but the active token's issue time changes on a re-pair.
  const pairedMs = devicePairedAt?.getTime() ?? null;
  const pairingBaseline = useRef<number | null>(null);
  // The current QR has been scanned once the active pairing differs from the one
  // captured when it was generated (first pairing: null → a timestamp; re-pair:
  // old timestamp → new one).
  const paired = !!ticket && pairedMs != null && pairedMs !== pairingBaseline.current;
  const awaitingScan = !!ticket && !paired;

  // While waiting for the scan, poll so the panel reflects the enrollment on its
  // own instead of showing "Aguardando" until a manual reload. `onChanged` is
  // `useAsync`'s reload (not a stable ref), so read it from a ref to avoid
  // resetting the interval each poll. Self-terminates once paired.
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
      // Snapshot the pairing in effect now; the new QR counts as scanned once it
      // changes. Generating the QR does NOT revoke the current device — that only
      // happens when the new code is redeemed (see redeemEnrollment).
      pairingBaseline.current = pairedMs;
      setTicket(await createEnrollment(inspectorId));
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao gerar o QR.");
    } finally {
      setWorking(false);
    }
  }

  async function handleRevoke() {
    if (!confirm("Revogar o acesso deste inspetor? O app dele deixará de sincronizar até parear um novo QR.")) return;
    setError(null);
    setWorking(true);
    try {
      await revokeAccess(inspectorId);
      setTicket(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao revogar.");
    } finally {
      setWorking(false);
    }
  }

  const canRevoke = status === "active" || status === "pending";

  return (
    <Card className="space-y-5 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Acesso do app</h2>
          <p className="text-sm text-muted-foreground">
            O inspetor entra no app lendo um QR Code — sem senha. Parear ativa o acesso; revogar desativa.
          </p>
        </div>
        <AccessBadge status={status} />
      </div>

      {status === "active" && !awaitingScan && (
        <p className="text-sm text-muted-foreground">
          Dispositivo pareado{deviceLastSeenAt ? ` · visto por último em ${fmtDateTime(deviceLastSeenAt)}` : ""}
          {deviceExpiresAt ? ` · expira por inatividade em ${fmtDateTime(deviceExpiresAt)}` : ""}.
        </p>
      )}

      {paired && (
        <div className="flex items-center gap-3 rounded-lg border border-conforme/40 bg-conforme/10 p-4 text-sm text-conforme">
          <CheckCircle2 className="shrink-0" />
          <span>
            <strong>Pareado com sucesso!</strong> O dispositivo do inspetor já está ativo.
          </span>
        </div>
      )}

      {awaitingScan && ticket && (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-border/70 bg-muted/30 p-5">
          <div className="rounded-lg bg-white p-3">
            <QRCodeSVG value={qrPayload(ticket)} size={196} />
          </div>
          <p className="text-center text-xs text-muted-foreground">
            {status === "active"
              ? "Repareamento — o dispositivo atual continua ativo até a leitura do novo QR…"
              : "Aguardando leitura no app…"}
          </p>
          <p className="text-center text-sm text-muted-foreground">
            Abra o app no celular do inspetor e escaneie. Válido até <strong>{fmtDateTime(ticket.expiresAt)}</strong>.
            <br />
            Aponta para <code className="text-xs">{ticket.url || API_URL}</code>.
            {!ticket.url && (
              <>
                <br />
                <span className="text-atencao">
                  PUBLIC_API_URL não está definido no servidor, então o QR usa o endereço local da web — um celular
                  não conseguirá conectar. Defina PUBLIC_API_URL com um endereço acessível pelo celular (o IP da LAN
                  em dev) e gere outro QR.
                </span>
              </>
            )}
          </p>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={working} onClick={handleGenerate}>
          {status === "active" || status === "pending" ? <RefreshCw /> : <QrCode />}
          {status === "active" ? "Reparear (novo QR)" : ticket ? "Gerar outro QR" : "Gerar QR de acesso"}
        </Button>
        {canRevoke && (
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground hover:text-destructive"
            disabled={working}
            onClick={handleRevoke}
          >
            <ShieldOff />
            Revogar acesso
          </Button>
        )}
      </div>
    </Card>
  );
}
