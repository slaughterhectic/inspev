import { useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { ClipboardList, GripVertical, Inbox, Lock, Search, Smartphone, TriangleAlert } from "lucide-react";
import { compareFila, type ChecklistTemplateSummary, type InspectorWithAccess, type OrdemServicoSummary, type Prioridade } from "@inspev/schema";
import { arrangeFila, atribuirOrdem, listChecklists, listInspectors, listOrdens, setPrioridadeOrdem, unassignOrdem } from "@/lib/api";
import { PriorityBadge, PrioritySelect } from "@/components/Priority";
import { useAsync } from "@/hooks/useAsync";
import { useLiveUpdates } from "@/lib/live";
import { useSession } from "@/lib/session";
import { useToast } from "@/components/ui/toast";
import { ScheduleBadge } from "@/components/ScheduleBadge";
import { Portal } from "@/components/ui/portal";
import { ConfirmModal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { QUEUE, planAssign, planReorder } from "@/lib/board";
import { cn, fmtOsNumero } from "@/lib/utils";

/**
 * Distribution board: the unassigned queue on the left and one long lane per
 * inspector. Drag an order into an inspector's lane to assign it, between
 * lanes to reassign, back to the queue to unassign. Orders already being
 * inspected or finished stay put. Within a lane, dropping a card onto another
 * arranges the inspector's working order (what their phone shows first), and
 * each card carries its priority. Built on the open-source @dnd-kit.
 */

const ACTIVE = new Set(["rascunho", "aberta", "atribuida", "em_inspecao"]);

const CARD = "card:";

export function DistributionPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useTranslation();
  const { has } = useSession();
  const { toast } = useToast();
  const navigate = useNavigate();
  const canMove = has("os.assign");
  const ordensQ = useAsync(listOrdens, []);
  const inspectorsQ = useAsync(listInspectors, []);
  const checklistsQ = useAsync(listChecklists, []);
  useLiveUpdates(ordensQ.reload, ["ordens-servico", "responses"]);

  const [query, setQuery] = useState("");
  const [pending, setPending] = useState<Record<string, string | null>>({}); // os id → inspector id (null = queue)
  // Optimistic lane order / priority while the save is in flight.
  const [arranged, setArranged] = useState<Record<string, string[]>>({});
  const [prio, setPrio] = useState<Record<string, Prioridade>>({});
  const [dragging, setDragging] = useState<OrdemServicoSummary | null>(null);
  const [pickFor, setPickFor] = useState<{ os: OrdemServicoSummary; inspetorId: string } | null>(null);
  // Every assignment change is confirmed first, spelling out who gains/loses the order.
  const [confirm, setConfirm] = useState<{ title: string; description: string; danger: boolean; label: string; run: () => Promise<void> } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const lastDrag = useRef(0);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const ordens = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (ordensQ.data ?? [])
      .filter((o) => ACTIVE.has(o.status))
      .map((o) => (o.id in pending ? { ...o, inspetorId: pending[o.id] ?? null } : o))
      .map((o) => ({ ...o, prioridade: prio[o.id] ?? o.prioridade }))
      .filter(
        (o) =>
          !q ||
          [o.clienteNome, o.veiculoPlaca, o.veiculoChassi, fmtOsNumero(o.numero), o.checklistNome]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(q)),
      );
  }, [ordensQ.data, pending, prio, query]);

  const inspectors = inspectorsQ.data ?? [];
  const lane = (id: string) => {
    const items = ordens.filter((o) => (o.inspetorId ?? QUEUE) === id).sort(compareFila);
    const order = arranged[id];
    if (!order) return items;
    const at = (o: OrdemServicoSummary) => (order.includes(o.id) ? order.indexOf(o.id) : Number.MAX_SAFE_INTEGER);
    return [...items].sort((a, b) => at(a) - at(b) || compareFila(a, b));
  };

  async function reorder(inspetorId: string, ids: string[]) {
    setArranged((a) => ({ ...a, [inspetorId]: ids }));
    try {
      await arrangeFila(inspetorId, ids);
      const name = inspectors.find((i) => i.id === inspetorId)?.name ?? "";
      toast(t("board.reordered", { name }), "success");
      await ordensQ.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setArranged(({ [inspetorId]: _drop, ...rest }) => rest);
    }
  }

  async function changePriority(os: OrdemServicoSummary, p: Prioridade) {
    setPrio((x) => ({ ...x, [os.id]: p }));
    try {
      await setPrioridadeOrdem(os.id, p);
      await ordensQ.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setPrio(({ [os.id]: _drop, ...rest }) => rest);
    }
  }

  async function assign(os: OrdemServicoSummary, inspetorId: string, checklistTemplateId: string) {
    const name = inspectors.find((i) => i.id === inspetorId)?.name ?? "";
    setPending((p) => ({ ...p, [os.id]: inspetorId }));
    try {
      await atribuirOrdem(os.id, { inspetorId, checklistTemplateId });
      toast(t("board.assigned", { os: fmtOsNumero(os.numero), name }), "success");
      ordensQ.reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      setPending(({ [os.id]: _drop, ...rest }) => rest);
    }
  }

  async function onDragEnd(e: DragEndEvent) {
    lastDrag.current = Date.now();
    setDragging(null);
    const os = ordens.find((o) => o.id === e.active.id);
    if (!os || !e.over) return;
    let overLane = String(e.over.id);
    if (overLane.startsWith(CARD)) {
      // Dropped onto a card: same lane = arrange the order; another lane = assign there.
      const target = ordens.find((o) => o.id === overLane.slice(CARD.length));
      if (!target) return;
      overLane = target.inspetorId ?? QUEUE;
      if (overLane === (os.inspetorId ?? QUEUE)) {
        if (overLane === QUEUE) return;
        const next = planReorder(lane(overLane).map((o) => o.id), os.id, target.id);
        if (next) await reorder(overLane, next);
        return;
      }
    }
    const plan = planAssign(os, overLane);
    if (plan.kind === "noop") return;
    if (plan.kind === "error") {
      toast(t(`board.err.${plan.reason}`), "error");
      return;
    }
    const num = fmtOsNumero(os.numero);
    const from = inspectors.find((i) => i.id === os.inspetorId)?.name ?? "";
    if (plan.kind === "unassign") {
      setConfirm({
        title: t("board.confirm.unassignTitle", { os: num }),
        description: t("board.confirm.unassignBody", { os: num, from }),
        danger: true,
        label: t("board.confirm.unassignAction"),
        run: async () => {
          setPending((p) => ({ ...p, [os.id]: null }));
          try {
            await unassignOrdem(os.id);
            toast(t("board.unassigned", { os: num }), "success");
            ordensQ.reload();
          } catch (err) {
            toast(err instanceof Error ? err.message : String(err), "error");
          } finally {
            setPending(({ [os.id]: _drop, ...rest }) => rest);
          }
        },
      });
      return;
    }
    if (plan.needsChecklist) {
      // The checklist picker doubles as the confirmation for this assignment.
      setPickFor({ os, inspetorId: plan.inspetorId });
      return;
    }
    const to = inspectors.find((i) => i.id === plan.inspetorId)?.name ?? "";
    const reassign = !!os.inspetorId;
    setConfirm({
      title: plan.started
        ? t("board.confirm.reassignStartedTitle", { os: num, from })
        : reassign
          ? t("board.confirm.reassignTitle", { os: num })
          : t("board.confirm.assignTitle", { os: num }),
      description: plan.started
        ? t("board.confirm.reassignStartedBody", { os: num, from, to })
        : reassign
          ? t("board.confirm.reassignBody", { os: num, from, to })
          : t("board.confirm.assignBody", { os: num, to }),
      danger: reassign,
      label: reassign ? t("board.confirm.reassignAction", { to }) : t("board.confirm.assignAction", { to }),
      run: () => assign(os, plan.inspetorId, os.checklistTemplateId!),
    });
  }

  const open = (id: string) => {
    if (Date.now() - lastDrag.current < 400) return;
    navigate(`/ordens-servico/${id}`);
  };
  const queue = lane(QUEUE);

  return (
    <div className={cn("space-y-5", !embedded && "animate-in")}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {!embedded && <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("board.title")}</h1>}
          <p className="text-sm text-muted-foreground">{canMove ? t("board.subtitle") : t("board.subtitleReadOnly")}</p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("board.search")} className="pl-9" />
        </div>
      </div>

      <DndContext
        sensors={sensors}
        onDragStart={(e: DragStartEvent) => {
          lastDrag.current = Date.now();
          setDragging(ordens.find((o) => o.id === e.active.id) ?? null);
        }}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          lastDrag.current = Date.now();
          setDragging(null);
        }}
      >
        <div className="-mx-4 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6 md:-mx-8 md:px-8">
          <div className="flex min-h-[calc(100vh-14rem)] gap-3">
            <Lane id={QUEUE} enabled={canMove} highlight>
              <LaneHeader
                icon={<Inbox className="size-4" />}
                title={t("board.queue")}
                subtitle={t("board.queueHint")}
                count={queue.length}
              />
              {queue.map((o) => (
                <BoardCard key={o.id} os={o} movable={canMove} onOpen={() => open(o.id)} onPriority={canMove ? (p) => changePriority(o, p) : undefined} />
              ))}
              {queue.length === 0 && <EmptyLane text={t("board.queueEmpty")} />}
            </Lane>

            {inspectors.map((ins) => {
              const items = lane(ins.id);
              return (
                <Lane key={ins.id} id={ins.id} enabled={canMove}>
                  <InspectorHeader inspector={ins} items={items} />
                  {items.map((o, i) => (
                    <BoardCard
                      key={o.id}
                      os={o}
                      position={i + 1}
                      movable={canMove}
                      onOpen={() => open(o.id)}
                      onPriority={canMove ? (p) => changePriority(o, p) : undefined}
                    />
                  ))}
                  {items.length === 0 && <EmptyLane text={t("board.laneEmpty")} />}
                </Lane>
              );
            })}
          </div>
        </div>

        {/* Portaled: the page root's mount animation leaves a CSS transform that
            would offset this position:fixed preview and break drop detection. */}
        <Portal>
          <DragOverlay dropAnimation={null} zIndex={60}>
            {dragging ? <CardBody os={dragging} movable overlay /> : null}
          </DragOverlay>
        </Portal>
      </DndContext>

      <ConfirmModal
        open={!!confirm}
        title={confirm?.title ?? ""}
        description={confirm?.description ?? ""}
        confirmLabel={confirm?.label}
        variant={confirm?.danger ? "danger" : "default"}
        loading={confirming}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm) return;
          setConfirming(true);
          try {
            await confirm.run();
          } finally {
            setConfirming(false);
            setConfirm(null);
          }
        }}
      />

      <ChecklistPicker
        open={!!pickFor}
        os={pickFor?.os ?? null}
        inspectorName={inspectors.find((i) => i.id === pickFor?.inspetorId)?.name ?? ""}
        checklists={checklistsQ.data ?? []}
        onCancel={() => setPickFor(null)}
        onConfirm={async (checklistId) => {
          const p = pickFor;
          setPickFor(null);
          if (p) await assign(p.os, p.inspetorId, checklistId);
        }}
      />
    </div>
  );
}

function Lane({ id, enabled, highlight = false, children }: { id: string; enabled: boolean; highlight?: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !enabled });
  return (
    <section
      ref={setNodeRef}
      className={cn(
        "flex w-72 shrink-0 flex-col gap-2 rounded-xl border p-2.5 transition-colors",
        highlight ? "border-primary/25 bg-primary/[0.04]" : "border-border bg-card/60",
        isOver && "border-primary bg-primary/10 ring-2 ring-primary/50",
      )}
    >
      {children}
    </section>
  );
}

function LaneHeader({ icon, title, subtitle, count }: { icon: React.ReactNode; title: string; subtitle: string; count: number }) {
  return (
    <div className="sticky top-0 flex items-start justify-between gap-2 px-1 pb-1">
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-semibold">
          {icon}
          {title}
        </p>
        <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
      </div>
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">{count}</span>
    </div>
  );
}

function InspectorHeader({ inspector, items }: { inspector: InspectorWithAccess; items: OrdemServicoSummary[] }) {
  const { t } = useTranslation();
  const todayKey = new Date().toDateString();
  const today = items.filter((o) => o.agendadaPara && new Date(o.agendadaPara).toDateString() === todayKey).length;
  const inProgress = items.filter((o) => o.status === "em_inspecao").length;
  const paired = inspector.accessStatus === "active";
  return (
    <div className="flex items-center gap-2.5 px-1 pb-1">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-bold text-primary">
        {inspector.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 truncate text-sm font-semibold">
          {inspector.name}
          {inspector.isResponsavelTecnico && <span className="rounded bg-primary/15 px-1 text-[10px] font-bold text-primary">RT</span>}
        </p>
        <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
          <Smartphone className={cn("size-3", paired ? "text-conforme" : "text-muted-foreground")} />
          {paired ? t("board.paired") : t("board.notPaired")}
          {today > 0 && <span>· {t("board.today", { count: today })}</span>}
          {inProgress > 0 && <span className="text-atencao">· {t("board.inProgress", { count: inProgress })}</span>}
        </p>
      </div>
      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-bold tabular-nums">{items.length}</span>
    </div>
  );
}

function EmptyLane({ text }: { text: string }) {
  return (
    <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-border/80 p-6 text-center text-xs text-muted-foreground">
      {text}
    </div>
  );
}

function BoardCard({
  os,
  movable,
  onOpen,
  position,
  onPriority,
}: {
  os: OrdemServicoSummary;
  movable: boolean;
  onOpen: () => void;
  position?: number;
  onPriority?: (p: Prioridade) => void;
}) {
  const draggable = movable && (os.status === "aberta" || os.status === "atribuida");
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: os.id, disabled: !draggable });
  // Every card is also a drop target, so a card dropped on it can take its place.
  const drop = useDroppable({ id: `${CARD}${os.id}`, disabled: !movable });
  const ref = (el: HTMLDivElement | null) => {
    setNodeRef(el);
    drop.setNodeRef(el);
  };
  return (
    <div
      ref={ref}
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
      onClick={onOpen}
      className={cn("touch-none rounded-lg", isDragging && "opacity-30", drop.isOver && !isDragging && "ring-2 ring-primary ring-offset-2 ring-offset-background")}
    >
      <CardBody os={os} movable={draggable} position={position} onPriority={onPriority} />
    </div>
  );
}

function CardBody({
  os,
  movable,
  overlay = false,
  position,
  onPriority,
}: {
  os: OrdemServicoSummary;
  movable: boolean;
  overlay?: boolean;
  position?: number;
  onPriority?: (p: Prioridade) => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className={cn(
        "group space-y-1.5 rounded-lg border border-border bg-background p-3 text-xs shadow-soft transition",
        movable ? "cursor-grab hover:border-primary/50 active:cursor-grabbing" : "cursor-pointer",
        os.status === "em_inspecao" && "border-atencao/50",
        overlay && "w-72 rotate-2 cursor-grabbing shadow-lift ring-2 ring-primary",
      )}
    >
      <div className="flex items-center gap-2">
        {position != null && (
          <span
            title={t("board.position")}
            className={cn(
              "inline-flex size-5 items-center justify-center rounded-full text-[10px] font-bold tabular-nums",
              os.filaPosicao != null ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
            )}
          >
            {position}
          </span>
        )}
        <span className="font-mono text-[11px] font-bold text-muted-foreground">{fmtOsNumero(os.numero)}</span>
        {onPriority ? (
          <PrioritySelect value={os.prioridade} onChange={onPriority} className="ml-auto" />
        ) : (
          <PriorityBadge value={os.prioridade} className="ml-auto" />
        )}
        <span className={onPriority || (os.prioridade && os.prioridade !== "normal") ? "" : "ml-auto"}>
          {movable ? (
            <GripVertical className="size-3.5 text-muted-foreground opacity-40 group-hover:opacity-100" />
          ) : (
            <Lock className="size-3 text-muted-foreground" />
          )}
        </span>
      </div>
      <div className="flex items-center gap-2">
        {(os.veiculoPlaca || os.veiculoChassi) && (
          <span className="rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-wider">
            {os.veiculoPlaca ?? os.veiculoChassi}
          </span>
        )}
        <span className="truncate text-sm font-semibold">{os.clienteNome}</span>
      </div>
      <p className={cn("flex items-center gap-1 truncate", os.checklistNome ? "text-muted-foreground" : "text-atencao")}>
        {os.checklistNome ? <ClipboardList className="size-3 shrink-0" /> : <TriangleAlert className="size-3 shrink-0" />}
        {os.checklistNome ?? t("board.noChecklist")}
      </p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
          {t(`serviceType.${os.tipoServico}`).split(" — ")[0]}
        </span>
        {os.status === "em_inspecao" && (
          <span className="rounded bg-atencao/15 px-1.5 py-0.5 text-[10px] font-semibold text-atencao">{t("status.em_inspecao")}</span>
        )}
        {os.status === "rascunho" && (
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">{t("status.rascunho")}</span>
        )}
        <ScheduleBadge when={os.agendadaPara} status={os.status} />
      </div>
    </div>
  );
}

function ChecklistPicker({
  open,
  os,
  inspectorName,
  checklists,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  os: OrdemServicoSummary | null;
  inspectorName: string;
  checklists: ChecklistTemplateSummary[];
  onCancel: () => void;
  onConfirm: (checklistId: string) => void;
}) {
  const { t } = useTranslation();
  const [choice, setChoice] = useState("");
  if (!open) return null;
  const options = checklists.filter((c) => c.isActive && (!os || c.serviceType === os.tipoServico || c.serviceType == null));
  return (
    <Portal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onClick={onCancel}>
      <div className="w-full max-w-md space-y-4 rounded-xl border border-border bg-card p-5 shadow-lift" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">{t("board.pickTitle")}</h2>
        <p className="text-sm text-muted-foreground">
          {os && t("board.pickBody", { os: fmtOsNumero(os.numero), name: inspectorName })}
        </p>
        <Select value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">{t("board.pickPlaceholder")}</option>
          {options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.sourceForm ? ` — ${c.sourceForm}` : ""}
            </option>
          ))}
        </Select>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>{t("common.cancel")}</Button>
          <Button
            disabled={!choice}
            onClick={() => {
              onConfirm(choice);
              setChoice("");
            }}
          >
            {t("board.pickConfirm")}
          </Button>
        </div>
      </div>
      </div>
    </Portal>
  );
}
