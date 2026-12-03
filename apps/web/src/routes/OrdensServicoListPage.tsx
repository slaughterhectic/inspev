import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Plus,
  Pencil,
  Trash2,
  ClipboardList,
  UserPlus,
  QrCode,
  RotateCcw,
  FileText,
  Download,
  CheckCircle2,
  Activity,
  ArrowRight,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import {
  type OrdemServicoStatus,
  type OrdemServicoSummary,
} from "@inspev/schema";
import {
  listOrdens,
  deleteOrdem,
  listInspectors,
  listChecklists,
  atribuirOrdem,
  fetchLaudoPdfBlobUrl,
} from "@/lib/api";
import { PdfLinkButton } from "@/components/PdfLinkButton";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { useToast } from "@/components/ui/toast";
import { ConfirmModal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Portal } from "@/components/ui/portal";
import { ScheduleBadge } from "@/components/ScheduleBadge";
import { PriorityBadge } from "@/components/Priority";
import { useLiveUpdates } from "@/lib/live";
import { fmtOsNumero, OS_STATUS_VARIANT } from "@/lib/utils";

const ASSIGNABLE_STATUSES = new Set<OrdemServicoStatus>(["aberta", "atribuida"]);
const CLAIMABLE_STATUSES = new Set<OrdemServicoStatus>(["aberta", "atribuida", "em_inspecao"]);
const REPORT_STATUSES = new Set<OrdemServicoStatus>(["aprovada", "reprovada", "emitida", "entregue", "em_inspecao"]);

export function OrdensServicoListPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { has } = useSession();
  const { toast } = useToast();
  const { data, loading, error, reload } = useAsync(listOrdens, []);

  const [deletingOs, setDeletingOs] = useState<{ id: string; numero: number } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [assigning, setAssigning] = useState<OrdemServicoSummary | null>(null);
  const [showingQr, setShowingQr] = useState<OrdemServicoSummary | null>(null);

  // Server push (SSE): refetch the instant an OS or inspection changes anywhere.
  useLiveUpdates(reload, ["ordens-servico", "responses", "laudos", "certificates"]);

  if (!has("os.view")) {
    return <p className="text-sm text-muted-foreground">{t("common.error")}: {t("common.noPermission")}</p>;
  }

  async function confirmDelete() {
    if (!deletingOs) return;
    setIsDeleting(true);
    try {
      await deleteOrdem(deletingOs.id);
      toast(t("workOrders.deletedToast", { numero: fmtOsNumero(deletingOs.numero) }), "success");
      setDeletingOs(null);
      void reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : t("common.deleteError"), "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("workOrders.title")}</h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-conforme/30 bg-conforme/10 px-2.5 py-0.5 text-xs font-semibold text-conforme">
              <span className="size-2 rounded-full bg-conforme animate-pulse" />
              {t("workOrders.realtimeBadge")}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{t("workOrders.subtitle")}</p>
        </div>
        {has("os.create") && (
          <Button onClick={() => navigate("/ordens-servico/nova")} className="shadow-xs font-semibold">
            <Plus className="size-4" />
            {t("workOrders.newOs")}
          </Button>
        )}
      </div>

      {loading && !data && (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl border border-border/70 bg-muted/40" />
          ))}
        </div>
      )}

      {error && !data && (
        <Card className="p-6 text-sm text-destructive border-destructive/30 bg-destructive/[0.02]">
          {error.message}{" "}
          <button className="font-semibold underline underline-offset-4 ml-2" onClick={reload}>
            {t("common.retry")}
          </button>
        </Card>
      )}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-4 px-6 py-16 text-center border-dashed">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <ClipboardList className="size-7" />
          </div>
          <div className="space-y-1">
            <p className="font-semibold text-lg">{t("workOrders.noneYet")}</p>
            <p className="text-sm text-muted-foreground">{t("workOrders.noneSubtitle")}</p>
          </div>
          {has("os.create") && (
            <Button onClick={() => navigate("/ordens-servico/nova")}>
              <Plus className="size-4" />
              {t("workOrders.newOs")}
            </Button>
          )}
        </Card>
      )}

      {data && data.length > 0 && (
        <div className="space-y-3">
          {data.map((os, i) => {
            const hasReport = REPORT_STATUSES.has(os.status);
            const isApproved = os.status === "aprovada" || os.status === "emitida";

            return (
              <Card
                key={os.id}
                style={{ animationDelay: `${i * 30}ms` }}
                className="group relative flex flex-col gap-3 p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 sm:p-4.5 transition-all hover:border-primary/40 hover:bg-card/90 hover:shadow-md"
              >
                <div
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-4"
                  onClick={() => navigate(`/ordens-servico/${os.id}`)}
                >
                  <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-muted/40 font-mono text-sm font-bold text-foreground">
                    #{fmtOsNumero(os.numero).replace("OS-", "")}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold text-base group-hover:text-primary transition-colors">
                        {os.clienteNome}
                      </span>
                      {os.veiculoPlaca && (
                        <span className="inline-flex items-center rounded-md border border-border/90 bg-muted/70 px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-foreground">
                          {os.veiculoPlaca}
                        </span>
                      )}
                      <Badge variant={OS_STATUS_VARIANT[os.status]} className="font-semibold text-xs">
                        {t(`status.${os.status}`)}
                      </Badge>
                      <ScheduleBadge when={os.agendadaPara} status={os.status} />
                      <PriorityBadge value={os.prioridade} />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>{t(`serviceType.${os.tipoServico}`) || os.tipoServico.toUpperCase()}</span>
                      {os.inspetorNome && (
                        <>
                          <span>•</span>
                          <span className="font-medium text-foreground/80">{os.inspetorNome}</span>
                        </>
                      )}
                      {os.checklistNome && (
                        <>
                          <span>•</span>
                          <span className="truncate max-w-xs">{os.checklistNome}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-nowrap">
                  {/* DIRECT REPORT BUTTON */}
                  {hasReport && (
                    <div className="flex items-center gap-1.5 bg-primary/10 border border-primary/20 rounded-lg p-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigate(`/ordens-servico/${os.id}/laudo`)}
                        className="h-8 gap-1.5 px-3 text-xs font-bold text-primary hover:bg-primary/20 hover:text-primary"
                        title={t("workOrders.viewReport")}
                      >
                        <FileText className="size-3.5" />
                        {t("workOrders.viewReport")}
                      </Button>
                      <PdfLinkButton
                        fetchUrl={() => fetchLaudoPdfBlobUrl(os.id)}
                        title={t("workOrders.downloadPdf")}
                        className="inline-flex size-8 items-center justify-center rounded-md text-primary hover:bg-primary/20 transition-colors"
                      >
                        <Download className="size-3.5" />
                      </PdfLinkButton>
                    </div>
                  )}

                  {/* ACTION CONTROLS */}
                  <div className="flex items-center gap-0.5">
                    {/* The work-order QR is for claiming an order still open for inspection. */}
                    {CLAIMABLE_STATUSES.has(os.status) && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        title={t("workOrders.qrCode")}
                        onClick={() => setShowingQr(os)}
                      >
                        <QrCode className="size-4" />
                      </Button>
                    )}
                    {has("os.assign") && ASSIGNABLE_STATUSES.has(os.status) && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        title={os.status === "atribuida" ? t("workOrders.reassign") : t("workOrders.assignInspector")}
                        onClick={() => setAssigning(os)}
                      >
                        <UserPlus className="size-4" />
                      </Button>
                    )}
                    {has("os.create") && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        title={t("workOrders.newInspectionFrom")}
                        onClick={() => navigate(`/ordens-servico/nova?from=${os.id}`)}
                      >
                        <RotateCcw className="size-4" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      title={t("common.edit")}
                      onClick={() => navigate(`/ordens-servico/${os.id}`)}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    {has("os.assign") && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        title={t("common.delete")}
                        onClick={() => setDeletingOs({ id: os.id, numero: os.numero })}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {assigning && (
        <AssignDialog
          os={assigning}
          onClose={() => setAssigning(null)}
          onAssigned={() => {
            setAssigning(null);
            toast(t("workOrders.assignedToast"), "success");
            void reload();
          }}
        />
      )}

      {showingQr && <WorkOrderQrDialog os={showingQr} onClose={() => setShowingQr(null)} />}

      <ConfirmModal
        open={!!deletingOs}
        title={t("dialogs.deleteTitle")}
        description={deletingOs ? t("workOrders.deleteConfirmNamed", { numero: fmtOsNumero(deletingOs.numero) }) : ""}
        confirmLabel={t("common.delete")}
        cancelLabel={t("common.cancel")}
        variant="danger"
        loading={isDeleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeletingOs(null)}
      />
    </div>
  );
}

function WorkOrderQrDialog({ os, onClose }: { os: OrdemServicoSummary; onClose: () => void }) {
  const { t } = useTranslation();
  const payload = JSON.stringify({ v: 1, ordemServicoId: os.id });

  return (
    <Portal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150" role="dialog" aria-modal="true" onClick={onClose}>
      <Card className="w-full max-w-sm space-y-5 p-6 text-center border-border/80 shadow-2xl bg-card" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-1">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-muted-foreground">{fmtOsNumero(os.numero)}</p>
          <h2 className="text-xl font-bold tracking-tight">{t("workOrders.qrCode")}</h2>
          <p className="text-xs text-muted-foreground leading-relaxed">{t("workOrders.qrSubtitle")}</p>
        </div>
        <div className="flex justify-center rounded-xl bg-white p-4 shadow-inner">
          <QRCodeSVG value={payload} size={190} className="max-w-full h-auto" />
        </div>
        <Button variant="outline" onClick={onClose} className="w-full font-semibold">
          {t("common.close")}
        </Button>
      </Card>
    </div>
    </Portal>
  );
}

function AssignDialog({
  os,
  onClose,
  onAssigned,
}: {
  os: OrdemServicoSummary;
  onClose: () => void;
  onAssigned: () => void;
}) {
  const { t } = useTranslation();
  const inspectorsQ = useAsync(listInspectors, []);
  const checklistsQ = useAsync(listChecklists, []);
  const [inspetorId, setInspetorId] = useState(os.inspetorId ?? "");
  const [checklistTemplateId, setChecklistTemplateId] = useState(os.checklistTemplateId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inspectors = inspectorsQ.data ?? [];
  const checklists = (checklistsQ.data ?? []).filter(
    (c) => c.isActive && (c.serviceType === os.tipoServico || c.serviceType == null),
  );

  async function handleAssign() {
    if (!inspetorId || !checklistTemplateId) {
      setError(t("workOrders.chooseInspectorAndChecklist"));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await atribuirOrdem(os.id, { inspetorId, checklistTemplateId });
      onAssigned();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("workOrders.assignError"));
      setSaving(false);
    }
  }

  return (
    <Portal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150" role="dialog" aria-modal="true" onClick={onClose}>
      <Card className="w-full max-w-md space-y-5 p-6 border-border/80 shadow-2xl bg-card" onClick={(e) => e.stopPropagation()}>
        <div className="space-y-1">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {fmtOsNumero(os.numero)} · {t(`serviceType.${os.tipoServico}`) || os.tipoServico.toUpperCase()}
          </p>
          <h2 className="text-xl font-bold tracking-tight">{t("workOrders.assignInspector")}</h2>
          <p className="text-sm text-muted-foreground">
            {os.clienteNome} · {os.veiculoPlaca || os.veiculoChassi || t("workOrders.noVehicle")}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="assignInspetor">{t("workOrders.inspector")}</Label>
          <Select id="assignInspetor" value={inspetorId} onChange={(e) => setInspetorId(e.target.value)}>
            <option value="">{t("common.select")}</option>
            {inspectors.map((ins) => (
              <option key={ins.id} value={ins.id}>{ins.name}</option>
            ))}
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="assignChecklist">{t("workOrders.checklist")}</Label>
          <Select id="assignChecklist" value={checklistTemplateId} onChange={(e) => setChecklistTemplateId(e.target.value)}>
            <option value="">{t("common.select")}</option>
            {checklists.map((c) => (
              <option key={c.id} value={c.id}>
                {`${c.name}${c.serviceType == null ? t("workOrders.genericSuffix") : ""}`}
              </option>
            ))}
          </Select>
          {checklists.length === 0 && (
            <p className="text-xs text-muted-foreground">{t("workOrders.filterByService")}</p>
          )}
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex justify-end gap-2.5 pt-2">
          <Button variant="ghost" onClick={onClose} disabled={saving}>{t("common.cancel")}</Button>
          <Button onClick={handleAssign} disabled={saving}>{saving ? t("common.saving") : t("common.confirm")}</Button>
        </div>
      </Card>
    </div>
    </Portal>
  );
}
