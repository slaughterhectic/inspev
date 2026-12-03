import { OsTimeline } from "@/components/OsTimeline";
import { SiteRequestLink } from "@/components/SiteRequestLink";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Building2, ChevronDown, RotateCcw, Download, FileText, IdCard, type LucideIcon, StickyNote, Truck, UserCheck, Wrench } from "lucide-react";
import * as Collapsible from "@radix-ui/react-collapsible";
import { QRCodeSVG } from "qrcode.react";
import {
  InspectionKind,
  PRIORIDADES,
  type Prioridade,
  isValidPlate,
  NewOrdemServico,
  ServiceType,
  UpdateOrdemServico,
  VEHICLE_REGISTRATION_KEYS,
  type VehicleRegistration,
} from "@inspev/schema";
import {
  ApiError,
  createOrdem,
  fetchLaudoPdfBlobUrl,
  getOrdem,
  getLaudo,
  listChecklists,
  listInspectors,
  updateOrdem,
} from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useFieldErrors } from "@/lib/form";
import { useSession } from "@/lib/session";
import { Button, buttonVariants } from "@/components/ui/button";
import { PdfLinkButton } from "@/components/PdfLinkButton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FieldError } from "@/components/ui/field-error";
import { Badge } from "@/components/ui/badge";
import { ConfirmModal } from "@/components/ui/modal";
import { VehicleRegistrationFields, hasVehicleRegistration } from "@/components/VehicleRegistrationFields";
import { fmtOsNumero, formatCpfCnpj, formatPlateInput, OS_STATUS_VARIANT } from "@/lib/utils";

/** Date → value for an <input type="datetime-local"> (local time, minute precision). */
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function SectionHeader({ icon: Icon, title, subtitle }: { icon: LucideIcon; title: string; subtitle?: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-[18px]" />
      </div>
      <div className="space-y-0.5">
        <h2 className="text-lg font-semibold leading-tight">{title}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
    </div>
  );
}

export function OrdemServicoEditorPage({ mode }: { mode: "create" | "edit" }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  // "Nova inspeção" from an existing OS: prefill client/vehicle/CRLV/checklist from it.
  const [searchParams] = useSearchParams();
  const fromId = mode === "create" ? searchParams.get("from") : null;
  const { has } = useSession();

  const loaded = useAsync(
    () => (mode === "edit" && id ? getOrdem(id) : fromId ? getOrdem(fromId) : Promise.resolve(null)),
    [mode, id, fromId],
  );
  const inspectorsQ = useAsync(listInspectors, []);
  const checklistsQ = useAsync(listChecklists, []);

  const [tipoServico, setTipoServico] = useState("csv");
  const [modalidade, setModalidade] = useState("");
  const [prioridade, setPrioridade] = useState<Prioridade>("normal");
  const [clienteNome, setClienteNome] = useState("");
  const [clienteDocumento, setClienteDocumento] = useState("");
  const [clienteContato, setClienteContato] = useState("");
  const [veiculoPlaca, setVeiculoPlaca] = useState("");
  const [veiculoChassi, setVeiculoChassi] = useState("");
  const [veiculoDescricao, setVeiculoDescricao] = useState("");
  const [inspetorId, setInspetorId] = useState("");
  const [checklistTemplateId, setChecklistTemplateId] = useState("");
  const [agendadaPara, setAgendadaPara] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [registro, setRegistro] = useState<VehicleRegistration>({});
  const [registroOpen, setRegistroOpen] = useState(false);
  const registroTouched = useRef(false);

  // Editing: show the CRLV data already on this OS's laudo.
  const laudoQ = useAsync(
    () => {
      const source = mode === "edit" ? id : fromId;
      return source && has("laudos.view") ? getLaudo(source) : Promise.resolve(null);
    },
    [mode, id, fromId],
  );
  useEffect(() => {
    const l = laudoQ.data?.laudo;
    if (!l || registroTouched.current) return;
    // Copying from another OS: the CRLV data must be sent with the new OS.
    if (fromId) registroTouched.current = true;
    const reg = Object.fromEntries(VEHICLE_REGISTRATION_KEYS.map((k) => [k, l[k] ?? null])) as VehicleRegistration;
    setRegistro(reg);
    if (hasVehicleRegistration(reg)) setRegistroOpen(true);
  }, [laudoQ.data]);

  const [saving, setSaving] = useState(false);
  const [confirmStarted, setConfirmStarted] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { errors, validate, clear } = useFieldErrors();

  const seeded = useRef(false);
  useEffect(() => {
    const os = loaded.data;
    if (!os || seeded.current) return;
    seeded.current = true;
    setTipoServico(os.tipoServico);
    // A follow-up to a failed inspection is a "retorno"; otherwise keep the source modality.
    setModalidade(fromId && os.status === "reprovada" ? "retorno" : (os.modalidade ?? ""));
    setPrioridade(os.prioridade ?? "normal");
    setClienteNome(os.clienteNome);
    setClienteDocumento(formatCpfCnpj(os.clienteDocumento ?? ""));
    setClienteContato(os.clienteContato ?? "");
    setVeiculoPlaca(os.veiculoPlaca ?? "");
    setVeiculoChassi(os.veiculoChassi ?? "");
    setVeiculoDescricao(os.veiculoDescricao ?? "");
    setInspetorId(os.inspetorId ?? "");
    setChecklistTemplateId(os.checklistTemplateId ?? "");
    setAgendadaPara(!fromId && os.agendadaPara ? toLocalInput(os.agendadaPara) : "");
    setObservacoes(fromId ? t("workOrders.followUpNote", { numero: fmtOsNumero(os.numero) }) : (os.observacoes ?? ""));
  }, [loaded.data]);

  const docPending = mode === "create" && !clienteDocumento.trim();

  async function save(asRascunho: boolean) {
    setSubmitError(null);

    const payload = {
      tipoServico,
      modalidade: modalidade || null,
      prioridade,
      clienteNome: clienteNome.trim(),
      clienteDocumento: clienteDocumento.trim() || null,
      clienteContato: clienteContato.trim() || null,
      veiculoPlaca: veiculoPlaca.trim() || null,
      veiculoChassi: veiculoChassi.trim() || null,
      veiculoDescricao: veiculoDescricao.trim() || null,
      inspetorId: inspetorId || null,
      checklistTemplateId: checklistTemplateId || null,
      agendadaPara: agendadaPara || null,
      observacoes: observacoes.trim() || null,
      ...(registroTouched.current && has("laudos.edit") ? { veiculoRegistro: registro } : {}),
    };

    setSaving(true);
    try {
      if (mode === "edit" && id) {
        const data = validate(UpdateOrdemServico, payload);
        if (!data) return;
        await updateOrdem(id, data);
      } else {
        const data = validate(NewOrdemServico, { ...payload, status: asRascunho ? "rascunho" : "aberta" });
        if (!data) return;
        await createOrdem(data);
      }
      navigate("/ordens-servico");
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : t("workOrders.saveError"));
    } finally {
      setSaving(false);
    }
  }

  // The order is being inspected on a phone: moving it to someone else means
  // that inspector's work will be refused — confirm explicitly.
  const startedOs = mode === "edit" && loaded.data?.status === "em_inspecao" ? loaded.data : null;
  const movingStarted = !!startedOs && (inspetorId || null) !== (startedOs.inspetorId ?? null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (movingStarted) {
      setConfirmStarted(true);
      return;
    }
    void save(false);
  }

  if (mode === "edit" && loaded.loading && !loaded.data) {
    return <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-muted/40" />;
  }
  if (mode === "edit" && loaded.error && !loaded.data) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-destructive">{t("workOrders.loadError", { message: loaded.error.message })}</p>
        <Button variant="outline" onClick={() => navigate("/ordens-servico")}>
          <ArrowLeft />
          {t("common.back")}
        </Button>
      </div>
    );
  }

  const inspectors = inspectorsQ.data ?? [];
  const activeChecklists = (checklistsQ.data ?? []).filter((c) => c.isActive);
  const visibleChecklists = activeChecklists.filter(
    (c) => c.serviceType === tipoServico || c.serviceType == null,
  );
  const selectedMissing =
    checklistTemplateId && !visibleChecklists.some((c) => c.id === checklistTemplateId)
      ? activeChecklists.find((c) => c.id === checklistTemplateId)
      : undefined;
  const checklistOptions = selectedMissing ? [selectedMissing, ...visibleChecklists] : visibleChecklists;

  function handleTipoServicoChange(next: string) {
    setTipoServico(next);
    clear("tipoServico");
    const exact = activeChecklists.filter((c) => c.serviceType === next);
    if (exact.length === 1) {
      setChecklistTemplateId(exact[0]!.id);
    } else if (
      checklistTemplateId &&
      !activeChecklists.some(
        (c) => c.id === checklistTemplateId && (c.serviceType === next || c.serviceType == null),
      )
    ) {
      setChecklistTemplateId("");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="animate-in space-y-8 pb-24">
      <ConfirmModal
        open={confirmStarted}
        title={t("board.confirm.reassignStartedTitle", { os: startedOs ? fmtOsNumero(startedOs.numero) : "", from: startedOs?.inspetorNome ?? "" })}
        description={t("board.confirm.reassignStartedBody", {
          os: startedOs ? fmtOsNumero(startedOs.numero) : "",
          from: startedOs?.inspetorNome ?? "",
          to: inspectorsQ.data?.find((i) => i.id === inspetorId)?.name ?? t("workOrders.unassigned"),
        })}
        variant="danger"
        loading={saving}
        onConfirm={() => {
          setConfirmStarted(false);
          void save(false);
        }}
        onCancel={() => setConfirmStarted(false)}
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <Button type="button" variant="outline" size="icon" aria-label={t("common.back")} onClick={() => navigate("/ordens-servico")} className="shrink-0">
            <ArrowLeft />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span>
                {mode === "edit"
                  ? loaded.data ? fmtOsNumero(loaded.data.numero) : ""
                  : fromId && loaded.data
                    ? t("workOrders.newOsFrom", { numero: fmtOsNumero(loaded.data.numero) })
                    : t("workOrders.newOs")}
              </span>
            </p>
            <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">
              <span>{clienteNome.trim() || t("workOrders.clientNotProvided")}</span>
            </h1>
          </div>
        </div>
        {mode === "edit" && loaded.data && (
          <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
            {id && <SiteRequestLink osId={id} />}
            {has("laudos.view") && (
              <>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  className="font-semibold gap-1.5 shadow-xs"
                  onClick={() => navigate(`/ordens-servico/${id}/laudo`)}
                >
                  <FileText className="size-4" />
                  {t("workOrders.viewReport")}
                </Button>
                <PdfLinkButton
                  fetchUrl={() => fetchLaudoPdfBlobUrl(id!)}
                  className={buttonVariants({ variant: "outline", size: "sm" }) + " font-semibold gap-1.5"}
                >
                  <Download className="size-4" />
                  {t("workOrders.downloadPdf")}
                </PdfLinkButton>
              </>
            )}
            {has("os.create") && (
              <Button type="button" variant="outline" size="sm" className="gap-1.5 font-semibold" onClick={() => navigate(`/ordens-servico/nova?from=${id}`)}>
                <RotateCcw className="size-4" />
                {t("workOrders.newInspectionFrom")}
              </Button>
            )}
            <Badge variant={OS_STATUS_VARIANT[loaded.data.status]} className="shrink-0 font-semibold">
              {t(`status.${loaded.data.status}`)}
            </Badge>
          </div>
        )}
      </div>

      <Card className="space-y-5 border-primary/30 bg-primary/[0.03] p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Wrench className="size-[18px]" />
          </div>
          <div className="space-y-0.5">
            <Label htmlFor="tipoServico" className="text-base font-semibold leading-tight">{t("workOrders.serviceTypeTitle")}</Label>
            <p className="text-sm text-muted-foreground">
              {t("workOrders.serviceTypeHint")}
            </p>
          </div>
        </div>
        <div className="sm:max-w-md">
          <Select
            id="tipoServico"
            value={tipoServico}
            onChange={(e) => handleTipoServicoChange(e.target.value)}
            aria-invalid={!!errors.tipoServico}
            className="h-12 text-base font-medium"
          >
            {ServiceType.options.map((value) => (
              <option key={value} value={value}>{t(`serviceType.${value}`)}</option>
            ))}
          </Select>
        </div>
        <FieldError>{errors.tipoServico}</FieldError>

        <div className="grid gap-4 border-t border-border/60 pt-5 sm:grid-cols-2">
          <div className="space-y-2 sm:max-w-xs">
            <Label htmlFor="modalidade">{t("workOrders.modality")}</Label>
            <Select id="modalidade" value={modalidade} onChange={(e) => setModalidade(e.target.value)}>
              <option value="">{t("workOrders.modalityNone")}</option>
              {InspectionKind.options.map((value) => (
                <option key={value} value={value}>{t(`inspectionKind.${value}`)}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-2 sm:max-w-xs">
            <Label htmlFor="prioridade">{t("priority.label")}</Label>
            <Select id="prioridade" value={prioridade} onChange={(e) => setPrioridade(e.target.value as Prioridade)}>
              {PRIORIDADES.map((value) => (
                <option key={value} value={value}>{t(`priority.${value}`)}</option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      <Card className="space-y-5 p-6">
        <SectionHeader icon={Building2} title={t("workOrders.client")} subtitle={t("workOrders.clientSubtitle")} />
        <div className="space-y-2">
          <Label htmlFor="clienteNome">{t("workOrders.clientNameLabel")}</Label>
          <Input
            id="clienteNome"
            value={clienteNome}
            onChange={(e) => {
              setClienteNome(e.target.value);
              clear("clienteNome");
            }}
            aria-invalid={!!errors.clienteNome}
            placeholder="Ex.: Transportadora Exemplo Ltda"
            maxLength={200}
            autoFocus={mode === "create"}
          />
          <FieldError>{errors.clienteNome}</FieldError>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="clienteDocumento">{t("workOrders.clientDocLabel")}</Label>
            <Input
              id="clienteDocumento"
              value={clienteDocumento}
              onChange={(e) => {
                setClienteDocumento(formatCpfCnpj(e.target.value));
                clear("clienteDocumento");
              }}
              aria-invalid={!!errors.clienteDocumento}
              placeholder={t("workOrders.clientDocPlaceholder")}
              inputMode="numeric"
              maxLength={18}
            />
            <FieldError>{errors.clienteDocumento}</FieldError>
            {docPending && !errors.clienteDocumento && (
              <p className="text-xs text-atencao">
                {t("workOrders.draftWarning")}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="clienteContato">{t("workOrders.contact")}</Label>
            <Input
              id="clienteContato"
              value={clienteContato}
              onChange={(e) => setClienteContato(e.target.value)}
              placeholder={t("workOrders.contactPlaceholder")}
              maxLength={200}
            />
          </div>
        </div>
      </Card>

      <Card className="space-y-5 p-6">
        <SectionHeader
          icon={Truck}
          title={t("workOrders.vehicle")}
          subtitle={t("workOrders.vehicleSubtitle")}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="veiculoPlaca">{t("workOrders.plate")}</Label>
            <Input
              id="veiculoPlaca"
              value={veiculoPlaca}
              onChange={(e) => {
                setVeiculoPlaca(formatPlateInput(e.target.value));
                clear("veiculoPlaca");
              }}
              aria-invalid={!!errors.veiculoPlaca}
              placeholder="ABC1D23"
              maxLength={7}
              className="font-mono uppercase"
            />
            {errors.veiculoPlaca ? (
              <FieldError>{errors.veiculoPlaca}</FieldError>
            ) : veiculoPlaca && isValidPlate(veiculoPlaca) ? (
              <p className="text-xs text-conforme">{t("workOrders.plateValid")}</p>
            ) : veiculoPlaca ? (
              <p className="text-xs text-muted-foreground">{t("workOrders.plateFormatHint")}</p>
            ) : (
              <p className="text-xs text-muted-foreground">{t("workOrders.plateEmptyHint")}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="veiculoChassi">{t("workOrders.chassis")}</Label>
            <Input
              id="veiculoChassi"
              value={veiculoChassi}
              onChange={(e) => {
                setVeiculoChassi(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""));
                clear("veiculoPlaca");
              }}
              placeholder="9BWZZZ377VT004251"
              maxLength={17}
              className="font-mono uppercase"
            />
            <p className="text-xs text-muted-foreground">{t("workOrders.chassisHint")}</p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="veiculoDescricao">{t("workOrders.vehicleDescriptionLabel")}</Label>
          <Input
            id="veiculoDescricao"
            value={veiculoDescricao}
            onChange={(e) => setVeiculoDescricao(e.target.value)}
            placeholder={t("workOrders.vehicleDescriptionPlaceholder")}
            maxLength={200}
          />
        </div>

        {has("laudos.edit") && (
          <Collapsible.Root open={registroOpen} onOpenChange={setRegistroOpen} className="rounded-xl border border-border bg-muted/20">
            <Collapsible.Trigger asChild>
              <button type="button" className="flex w-full items-center gap-3 px-4 py-3 text-left">
                <IdCard className="size-[18px] shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{t("workOrders.crlvTitle")}</span>
                  <span className="block text-xs text-muted-foreground">{t("workOrders.crlvHint")}</span>
                </span>
                <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${registroOpen ? "rotate-180" : ""}`} />
              </button>
            </Collapsible.Trigger>
            <Collapsible.Content className="border-t border-border px-4 py-4">
              <VehicleRegistrationFields
                value={registro}
                onChange={(next) => {
                  registroTouched.current = true;
                  setRegistro(next);
                }}
              />
            </Collapsible.Content>
          </Collapsible.Root>
        )}
      </Card>

      <Card className="space-y-5 p-6">
        <SectionHeader
          icon={UserCheck}
          title={t("workOrders.assignment")}
          subtitle={t("workOrders.assignmentSubtitle")}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="inspetorId">{t("workOrders.responsibleInspector")}</Label>
            <Select id="inspetorId" value={inspetorId} onChange={(e) => setInspetorId(e.target.value)}>
              <option value="">{t("workOrders.unassigned")}</option>
              {inspectors.map((ins) => (
                <option key={ins.id} value={ins.id}>{ins.name}</option>
              ))}
            </Select>
            {startedOs && (
              <p className="text-xs font-medium text-atencao">{t("workOrders.startedOnPhone", { name: startedOs.inspetorNome ?? "" })}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="checklistTemplateId">{t("workOrders.checklistOfInspection")}</Label>
            <Select id="checklistTemplateId" value={checklistTemplateId} onChange={(e) => setChecklistTemplateId(e.target.value)}>
              <option value="">{t("workOrders.noneOption")}</option>
              {checklistOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {`${c.name}${c.serviceType == null ? t("workOrders.genericSuffix") : ""}`}
                </option>
              ))}
            </Select>
            <p className="text-xs text-muted-foreground">
              {visibleChecklists.length === 0
                ? t("workOrders.noChecklistForService")
                : t("workOrders.filteredByServiceType", { service: t(`serviceType.${tipoServico}`) })}
            </p>
          </div>
        </div>
        <div className="space-y-2 sm:max-w-xs">
          <Label htmlFor="agendadaPara">{t("workOrders.scheduledFor")}</Label>
          <Input id="agendadaPara" type="datetime-local" value={agendadaPara} onChange={(e) => setAgendadaPara(e.target.value)} />
        </div>
      </Card>

      <Card className="space-y-4 p-6">
        <SectionHeader icon={StickyNote} title={t("workOrders.notes")} />
        <Textarea
          id="observacoes"
          aria-label={t("workOrders.notes")}
          value={observacoes}
          onChange={(e) => setObservacoes(e.target.value)}
          placeholder={t("workOrders.notesPlaceholder")}
          maxLength={2000}
          rows={4}
        />
      </Card>

      {mode === "edit" && id && (
        <Card className="space-y-3 p-6 text-center">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">{t("workOrders.qrCode")}</h2>
          <p className="text-sm text-muted-foreground">{t("workOrders.qrSubtitle")}</p>
          <div className="flex justify-center rounded-lg bg-white p-4">
            <QRCodeSVG value={JSON.stringify({ v: 1, ordemServicoId: id })} size={180} />
          </div>
        </Card>
      )}

      {mode === "edit" && id && <OsTimeline osId={id} />}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:flex-nowrap sm:gap-4 sm:px-5">
          <p className="text-sm text-destructive">{submitError}</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" variant="ghost" onClick={() => navigate("/ordens-servico")}>{t("common.cancel")}</Button>
            {mode === "create" && (
              <Button type="button" variant="outline" disabled={saving} onClick={() => void save(true)}>{t("common.saveDraft")}</Button>
            )}
            <Button type="submit" disabled={saving}>
              {saving ? t("common.saving") : mode === "edit" ? t("common.saveChanges") : t("workOrders.submitCreate")}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
