import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Building2, type LucideIcon, StickyNote, Truck, UserCheck, Wrench } from "lucide-react";
import {
  INSPECTION_KIND_LABELS,
  isValidPlate,
  NewOrdemServico,
  OS_STATUS_LABELS,
  SERVICE_TYPE_LABELS,
  UpdateOrdemServico,
} from "@inspec/schema";
import {
  ApiError,
  createOrdem,
  getOrdem,
  listChecklists,
  listInspectors,
  updateOrdem,
} from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useFieldErrors } from "@/lib/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FieldError } from "@/components/ui/field-error";
import { Badge } from "@/components/ui/badge";
import { fmtOsNumero, formatCpfCnpj, formatPlateInput, OS_STATUS_VARIANT } from "@/lib/utils";

/** Date → value for an <input type="datetime-local"> (local time, minute precision). */
function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A section header: a muted icon tile + title + optional one-line subtitle. */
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
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const loaded = useAsync(
    () => (mode === "edit" && id ? getOrdem(id) : Promise.resolve(null)),
    [mode, id],
  );
  const inspectorsQ = useAsync(listInspectors, []);
  const checklistsQ = useAsync(listChecklists, []);

  const [tipoServico, setTipoServico] = useState("csv");
  const [modalidade, setModalidade] = useState("");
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

  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { errors, validate, clear } = useFieldErrors();

  // Seed the fields once when the OS first loads.
  const seeded = useRef(false);
  useEffect(() => {
    const os = loaded.data;
    if (!os || seeded.current) return;
    seeded.current = true;
    setTipoServico(os.tipoServico);
    setModalidade(os.modalidade ?? "");
    setClienteNome(os.clienteNome);
    setClienteDocumento(formatCpfCnpj(os.clienteDocumento ?? ""));
    setClienteContato(os.clienteContato ?? "");
    setVeiculoPlaca(os.veiculoPlaca ?? "");
    setVeiculoChassi(os.veiculoChassi ?? "");
    setVeiculoDescricao(os.veiculoDescricao ?? "");
    setInspetorId(os.inspetorId ?? "");
    setChecklistTemplateId(os.checklistTemplateId ?? "");
    setAgendadaPara(os.agendadaPara ? toLocalInput(os.agendadaPara) : "");
    setObservacoes(os.observacoes ?? "");
  }, [loaded.data]);

  // Whether "Abrir OS" would fail only for the missing document — i.e. the OS is
  // complete except that the client's CPF/CNPJ is still pending. That's the case
  // the "Salvar rascunho" path exists for, so we signpost it inline.
  const docPending = mode === "create" && !clienteDocumento.trim();

  async function save(asRascunho: boolean) {
    setSubmitError(null);

    const payload = {
      tipoServico,
      modalidade: modalidade || null,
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
    };

    // Validate against the right shape, then persist. Kept as two branches (not a
    // shared `data`) because create/update now carry different `status` types.
    setSaving(true);
    try {
      if (mode === "edit" && id) {
        // No status here — it's system-managed (create/atribuir/…); the update
        // preserves whatever status the OS currently has.
        const data = validate(UpdateOrdemServico, payload);
        if (!data) return; // field-level errors are now shown inline
        await updateOrdem(id, data);
      } else {
        // "Abrir OS" opens a complete OS (aberta); "Salvar rascunho" parks one
        // with documentation pending. A rascunho relaxes the CPF/CNPJ requirement.
        const data = validate(NewOrdemServico, { ...payload, status: asRascunho ? "rascunho" : "aberta" });
        if (!data) return;
        await createOrdem(data);
      }
      navigate("/ordens-servico");
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : "Falha ao salvar.");
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void save(false);
  }

  if (mode === "edit" && loaded.loading && !loaded.data) {
    return <div className="h-64 animate-pulse rounded-xl border border-border/70 bg-muted/40" />;
  }
  if (mode === "edit" && loaded.error && !loaded.data) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-destructive">Não foi possível carregar: {loaded.error.message}</p>
        <Button variant="outline" onClick={() => navigate("/ordens-servico")}>
          <ArrowLeft />
          Voltar
        </Button>
      </div>
    );
  }

  const inspectors = inspectorsQ.data ?? [];
  const activeChecklists = (checklistsQ.data ?? []).filter((c) => c.isActive);
  // Checklists offered for the chosen service: tagged for it, plus generic ones.
  const visibleChecklists = activeChecklists.filter(
    (c) => c.serviceType === tipoServico || c.serviceType == null,
  );
  // Keep a selection that was filtered out (e.g. seeded from an older OS) visible.
  const selectedMissing =
    checklistTemplateId && !visibleChecklists.some((c) => c.id === checklistTemplateId)
      ? activeChecklists.find((c) => c.id === checklistTemplateId)
      : undefined;
  const checklistOptions = selectedMissing ? [selectedMissing, ...visibleChecklists] : visibleChecklists;

  // Switching service narrows the checklist list — auto-pick the single match, and
  // drop a now-incompatible selection so the OS never points at the wrong checklist.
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
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="icon" aria-label="Voltar" onClick={() => navigate("/ordens-servico")}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {mode === "edit" ? loaded.data && fmtOsNumero(loaded.data.numero) : "Nova ordem de serviço"}
          </p>
          <h1 className="truncate text-2xl font-semibold tracking-tight">{clienteNome.trim() || "Cliente não informado"}</h1>
        </div>
        {mode === "edit" && loaded.data && (
          <Badge variant={OS_STATUS_VARIANT[loaded.data.status]} className="shrink-0">
            {OS_STATUS_LABELS[loaded.data.status]}
          </Badge>
        )}
      </div>

      {/* Serviço — Tipo de serviço leads (it selects the norm/laudo and filters the
          checklists); modalidade and, on edit, situação are complementary. */}
      <Card className="space-y-5 border-primary/30 bg-primary/[0.03] p-6">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Wrench className="size-[18px]" />
          </div>
          <div className="space-y-0.5">
            <Label htmlFor="tipoServico" className="text-base font-semibold leading-tight">
              Tipo de serviço
            </Label>
            <p className="text-sm text-muted-foreground">
              Define a norma e o laudo emitidos, e filtra os checklists disponíveis.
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
            {Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <FieldError>{errors.tipoServico}</FieldError>

        <div className="border-t border-border/60 pt-5">
          <div className="space-y-2 sm:max-w-xs">
            <Label htmlFor="modalidade">Modalidade</Label>
            <Select id="modalidade" value={modalidade} onChange={(e) => setModalidade(e.target.value)}>
              <option value="">Não informada</option>
              {Object.entries(INSPECTION_KIND_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      {/* Cliente */}
      <Card className="space-y-5 p-6">
        <SectionHeader icon={Building2} title="Cliente" subtitle="Quem solicitou a inspeção." />
        <div className="space-y-2">
          <Label htmlFor="clienteNome">Nome / Razão social</Label>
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
            <Label htmlFor="clienteDocumento">CNPJ / CPF</Label>
            <Input
              id="clienteDocumento"
              value={clienteDocumento}
              onChange={(e) => {
                setClienteDocumento(formatCpfCnpj(e.target.value));
                clear("clienteDocumento");
              }}
              aria-invalid={!!errors.clienteDocumento}
              placeholder="Opcional — CPF ou CNPJ"
              inputMode="numeric"
              maxLength={18}
            />
            <FieldError>{errors.clienteDocumento}</FieldError>
            {docPending && !errors.clienteDocumento && (
              <p className="text-xs text-atencao">
                Sem CPF/CNPJ, a OS será salva como <strong className="font-semibold">rascunho</strong> (documentação pendente).
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="clienteContato">Contato</Label>
            <Input
              id="clienteContato"
              value={clienteContato}
              onChange={(e) => setClienteContato(e.target.value)}
              placeholder="Opcional — telefone ou e-mail"
              maxLength={200}
            />
          </div>
        </div>
      </Card>

      {/* Veículo — placa OU chassi é obrigatório: o inspetor recebe essa identificação
          já preenchida (somente leitura) no aparelho. */}
      <Card className="space-y-5 p-6">
        <SectionHeader
          icon={Truck}
          title="Veículo"
          subtitle="Informe a placa ou, para veículo sem placa (novo/importado), o chassi."
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="veiculoPlaca">Placa</Label>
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
              <p className="text-xs text-conforme">✓ Placa válida ({veiculoPlaca.length === 7 && /[A-Z]$/.test(veiculoPlaca[4] ?? "") ? "Mercosul" : "antiga"}).</p>
            ) : veiculoPlaca ? (
              <p className="text-xs text-muted-foreground">Formato ABC1234 (antiga) ou ABC1D23 (Mercosul).</p>
            ) : (
              <p className="text-xs text-muted-foreground">Deixe em branco para identificar por chassi.</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="veiculoChassi">Chassi</Label>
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
            <p className="text-xs text-muted-foreground">Para veículo sem placa — 11 a 17 caracteres.</p>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="veiculoDescricao">Descrição</Label>
          <Input
            id="veiculoDescricao"
            value={veiculoDescricao}
            onChange={(e) => setVeiculoDescricao(e.target.value)}
            placeholder="Opcional — marca / modelo / tipo"
            maxLength={200}
          />
        </div>
      </Card>

      {/* Atribuição */}
      <Card className="space-y-5 p-6">
        <SectionHeader
          icon={UserCheck}
          title="Atribuição"
          subtitle="Opcional aqui — você também pode atribuir depois, pela lista de OS."
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="inspetorId">Inspetor responsável</Label>
            <Select id="inspetorId" value={inspetorId} onChange={(e) => setInspetorId(e.target.value)}>
              <option value="">Não atribuído</option>
              {inspectors.map((ins) => (
                <option key={ins.id} value={ins.id}>
                  {ins.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="checklistTemplateId">Checklist da inspeção</Label>
            <Select
              id="checklistTemplateId"
              value={checklistTemplateId}
              onChange={(e) => setChecklistTemplateId(e.target.value)}
            >
              <option value="">Nenhum</option>
              {checklistOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.serviceType == null ? " (genérico)" : ""}
                </option>
              ))}
            </Select>
            <p className="text-xs text-muted-foreground">
              {visibleChecklists.length === 0
                ? "Nenhum checklist cadastrado para este tipo de serviço."
                : `Filtrado por ${SERVICE_TYPE_LABELS[tipoServico as keyof typeof SERVICE_TYPE_LABELS] ?? "serviço"}.`}
            </p>
          </div>
        </div>
        <div className="space-y-2 sm:max-w-xs">
          <Label htmlFor="agendadaPara">Agendada para</Label>
          <Input
            id="agendadaPara"
            type="datetime-local"
            value={agendadaPara}
            onChange={(e) => setAgendadaPara(e.target.value)}
          />
        </div>
      </Card>

      {/* Observações */}
      <Card className="space-y-4 p-6">
        <SectionHeader icon={StickyNote} title="Observações" />
        <Textarea
          id="observacoes"
          aria-label="Observações"
          value={observacoes}
          onChange={(e) => setObservacoes(e.target.value)}
          placeholder="Opcional — anotações sobre a OS"
          maxLength={2000}
          rows={4}
        />
      </Card>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3">
          <p className="text-sm text-destructive">{submitError}</p>
          <div className="flex shrink-0 gap-2">
            <Button type="button" variant="ghost" onClick={() => navigate("/ordens-servico")}>
              Cancelar
            </Button>
            {mode === "create" && (
              <Button type="button" variant="outline" disabled={saving} onClick={() => void save(true)}>
                Salvar rascunho
              </Button>
            )}
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando…" : mode === "edit" ? "Salvar alterações" : "Abrir OS"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
