import { useCallback, useMemo, useRef, useState } from "react";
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
import { CalendarDays, ChevronLeft, ChevronRight, GripVertical, Inbox, Lock, UserX } from "lucide-react";
import type { InspectorWithAccess, OrdemServicoSummary } from "@inspev/schema";
import { listInspectors, listOrdens, rescheduleOrdem } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useLiveUpdates } from "@/lib/live";
import { useSession } from "@/lib/session";
import { useToast } from "@/components/ui/toast";
import { ACTIVE_STATUSES, countdown, useNow } from "@/lib/alerts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn, fmtOsNumero } from "@/lib/utils";
import { Portal } from "@/components/ui/portal";
import { ConfirmModal } from "@/components/ui/modal";
import { UNASSIGNED, planMove } from "@/lib/agenda";

/**
 * Weekly agenda of scheduled inspections, one row per inspector. Drag a card
 * (built on the open-source @dnd-kit) to another day to reschedule — keeping
 * its time — or to another inspector's row to reassign it. Orders without a
 * date wait in the "sem agendamento" tray and get 09:00 when dropped.
 */


const dayKey = (d: Date) => d.toLocaleDateString("sv-SE");
function startOfWeek(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  x.setDate(x.getDate() - dow);
  return x;
}
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

const STATUS_DOT: Record<string, string> = {
  aberta: "bg-slate-400",
  atribuida: "bg-primary",
  em_inspecao: "bg-atencao",
  aprovada: "bg-conforme",
  reprovada: "bg-nao-conforme",
  emitida: "bg-teal-400",
  entregue: "bg-slate-500",
  cancelada: "bg-slate-700",
  rascunho: "bg-slate-600",
};

export function AgendaPage({ embedded = false }: { embedded?: boolean } = {}) {
  const { t, i18n } = useTranslation();
  const { has } = useSession();
  const { toast } = useToast();
  const navigate = useNavigate();
  const canMove = has("os.assign");
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const ordensQ = useAsync(listOrdens, []);
  const inspectorsQ = useAsync(listInspectors, []);
  useLiveUpdates(ordensQ.reload, ["ordens-servico", "responses"]);
  // Optimistic overrides while a move is in flight.
  const [pending, setPending] = useState<Record<string, { agendadaPara: Date | null; inspetorId: string | null }>>({});
  const [dragging, setDragging] = useState<OrdemServicoSummary | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; description: string; danger: boolean; run: () => Promise<void> } | null>(null);
  const [confirming, setConfirming] = useState(false);
  // The pointer-up that ends a drag also fires a click on the card — ignore it.
  const lastDrag = useRef(0);
  const open = (id: string) => {
    if (Date.now() - lastDrag.current < 400) return;
    navigate(`/ordens-servico/${id}`);
  };
  // Mouse/touch drag, plus keyboard (Space to pick up, arrows to move, Space to drop).
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);
  const ordens = useMemo(
    () =>
      (ordensQ.data ?? []).map((o) => (pending[o.id] ? { ...o, ...pending[o.id] } : o)) as OrdemServicoSummary[],
    [ordensQ.data, pending],
  );
  const rows: { id: string; name: string; inspector?: InspectorWithAccess }[] = useMemo(
    () => [
      ...(inspectorsQ.data ?? []).map((i) => ({ id: i.id, name: i.name, inspector: i })),
      { id: UNASSIGNED, name: t("agenda.unassigned") },
    ],
    [inspectorsQ.data, t],
  );

  const weekKeys = new Set(days.map(dayKey));
  const scheduled = ordens.filter((o) => o.agendadaPara && weekKeys.has(dayKey(new Date(o.agendadaPara))));
  const unscheduled = ordens.filter((o) => !o.agendadaPara && ACTIVE_STATUSES.includes(o.status));
  const movable = (o: OrdemServicoSummary) => canMove && (ACTIVE_STATUSES.includes(o.status) || o.status === "rascunho");

  const cellOrders = (rowId: string, key: string) =>
    scheduled
      .filter((o) => (o.inspetorId ?? UNASSIGNED) === rowId && dayKey(new Date(o.agendadaPara!)) === key)
      .sort((a, b) => new Date(a.agendadaPara!).getTime() - new Date(b.agendadaPara!).getTime());

  const onDragStart = (e: DragStartEvent) => {
    lastDrag.current = Date.now();
    setDragging(ordens.find((o) => o.id === e.active.id) ?? null);
  };

  const onDragEnd = useCallback(
    async (e: DragEndEvent) => {
      lastDrag.current = Date.now();
      setDragging(null);
      const os = ordens.find((o) => o.id === e.active.id);
      if (!os || !e.over) return;
      const plan = planMove(os, String(e.over.id));
      if (plan.kind === "noop") return;
      if (plan.kind === "error") {
        toast(t(`agenda.${plan.reason}`), "error");
        return;
      }
      const target = plan.agendadaPara;
      const whenLabel = target.toLocaleString(i18n.language, { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
      const num = fmtOsNumero(os.numero);
      const nameOf = (id: string | null | undefined) => (inspectorsQ.data ?? []).find((i) => i.id === id)?.name ?? "";
      const reassign = !!plan.inspetorId;
      const started = reassign && os.status === "em_inspecao";
      setConfirm({
        title: started
          ? t("board.confirm.reassignStartedTitle", { os: num, from: nameOf(os.inspetorId) })
          : reassign
            ? t("agenda.confirm.reassignTitle", { os: num })
            : t("agenda.confirm.rescheduleTitle", { os: num }),
        description: started
          ? t("board.confirm.reassignStartedBody", { os: num, from: nameOf(os.inspetorId), to: nameOf(plan.inspetorId) })
          : reassign
          ? os.inspetorId
            ? t("agenda.confirm.reassignBody", { os: num, from: nameOf(os.inspetorId), to: nameOf(plan.inspetorId), when: whenLabel })
            : t("agenda.confirm.assignBody", { os: num, to: nameOf(plan.inspetorId), when: whenLabel })
          : t("agenda.confirm.rescheduleBody", { os: num, when: whenLabel, who: nameOf(os.inspetorId) || t("agenda.unassigned") }),
        danger: reassign && !!os.inspetorId,
        run: () => doMove(os, target, plan.inspetorId),
      });
    },
    [ordens, t, toast, i18n.language, inspectorsQ.data],
  );

  const doMove = async (os: OrdemServicoSummary, target: Date, inspetorId?: string) => {
      setPending((p) => ({ ...p, [os.id]: { agendadaPara: target, inspetorId: inspetorId ?? os.inspetorId } }));
      try {
        await rescheduleOrdem(os.id, {
          agendadaPara: target,
          ...(inspetorId ? { inspetorId } : {}),
        });
        toast(
          t("agenda.moved", {
            os: fmtOsNumero(os.numero),
            when: target.toLocaleString(i18n.language, { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
          }),
          "success",
        );
        ordensQ.reload();
      } catch (err) {
        toast(err instanceof Error ? err.message : String(err), "error");
      } finally {
        setPending((p) => {
          const { [os.id]: _drop, ...rest } = p;
          return rest;
        });
      }
  };

  const todayKey = dayKey(new Date());
  const rangeLabel = `${days[0]!.toLocaleDateString(i18n.language, { day: "2-digit", month: "short" })} – ${days[6]!.toLocaleDateString(i18n.language, { day: "2-digit", month: "short", year: "numeric" })}`;

  return (
    <div className={cn("space-y-5", !embedded && "animate-in")}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {!embedded && <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t("agenda.title")}</h1>}
          <p className="text-sm text-muted-foreground">{canMove ? t("agenda.subtitle") : t("agenda.subtitleReadOnly")}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" aria-label={t("agenda.prevWeek")} onClick={() => setWeekStart((w) => addDays(w, -7))}>
            <ChevronLeft />
          </Button>
          <Button variant="outline" onClick={() => setWeekStart(startOfWeek(new Date()))}>
            <CalendarDays className="size-4" />
            {t("agenda.today")}
          </Button>
          <Button variant="outline" size="icon" aria-label={t("agenda.nextWeek")} onClick={() => setWeekStart((w) => addDays(w, 7))}>
            <ChevronRight />
          </Button>
          <span className="ml-2 hidden text-sm font-semibold sm:inline">{rangeLabel}</span>
        </div>
      </div>

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => { lastDrag.current = Date.now(); setDragging(null); }}>
        {unscheduled.length > 0 && (
          <Card className="space-y-2 p-3">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Inbox className="size-4" />
              {t("agenda.unscheduled", { count: unscheduled.length })}
              {canMove && <span className="font-normal normal-case tracking-normal">· {t("agenda.unscheduledHint")}</span>}
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {unscheduled.map((o) => (
                <OsCard key={o.id} os={o} draggable={movable(o)} onOpen={() => open(o.id)} className="w-48 shrink-0" />
              ))}
            </div>
          </Card>
        )}

        <Card className="overflow-x-auto p-0">
          <div className="grid min-w-[980px]" style={{ gridTemplateColumns: "170px repeat(7, minmax(0, 1fr))" }}>
            <div className="sticky left-0 z-10 border-b border-r border-border bg-card p-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("agenda.inspector")}
            </div>
            {days.map((d) => {
              const k = dayKey(d);
              return (
                <div key={k} className={cn("border-b border-r border-border p-2 text-center last:border-r-0", k === todayKey && "bg-primary/10")}>
                  <p className="text-[11px] font-semibold uppercase text-muted-foreground">
                    {d.toLocaleDateString(i18n.language, { weekday: "short" })}
                  </p>
                  <p className={cn("text-lg font-bold tabular-nums", k === todayKey && "text-primary")}>{d.getDate()}</p>
                </div>
              );
            })}

            {rows.map((row) => (
              <Row key={row.id}>
                <div className="sticky left-0 z-10 flex items-center gap-2 border-b border-r border-border bg-card p-3">
                  {row.id === UNASSIGNED ? (
                    <UserX className="size-4 shrink-0 text-muted-foreground" />
                  ) : (
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-xs font-bold text-primary">
                      {row.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                    </span>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{row.name}</p>
                    {row.inspector?.isResponsavelTecnico && <p className="text-[10px] font-semibold text-primary">RT</p>}
                  </div>
                </div>
                {days.map((d) => {
                  const k = dayKey(d);
                  return (
                    <DayCell key={k} id={`${row.id}|${k}`} today={k === todayKey} enabled={canMove}>
                      {cellOrders(row.id, k).map((o) => (
                        <OsCard key={o.id} os={o} draggable={movable(o)} onOpen={() => open(o.id)} />
                      ))}
                    </DayCell>
                  );
                })}
              </Row>
            ))}
          </div>
        </Card>

        {/* Portaled: the page root's mount animation leaves a CSS transform, which
            would offset this position:fixed preview — and with it dnd-kit's
            collision detection, so drops never registered (same issue as modals). */}
        <Portal>
          <DragOverlay dropAnimation={null} zIndex={60}>
            {dragging ? <CardBody os={dragging} draggable overlay /> : null}
          </DragOverlay>
        </Portal>
      </DndContext>

      {(ordensQ.loading && !ordensQ.data) && <div className="h-40 animate-pulse rounded-xl bg-muted/40" />}

      <ConfirmModal
        open={!!confirm}
        title={confirm?.title ?? ""}
        description={confirm?.description ?? ""}
        confirmLabel={t("agenda.confirm.action")}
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
    </div>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function DayCell({ id, today, enabled, children }: { id: string; today: boolean; enabled: boolean; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled: !enabled });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "min-h-24 space-y-1.5 border-b border-r border-border p-1.5 transition-colors last:border-r-0",
        today && "bg-primary/[0.04]",
        isOver && "bg-primary/15 ring-2 ring-inset ring-primary/60",
      )}
    >
      {children}
    </div>
  );
}

/** Grid card: the draggable wrapper. The drag preview uses the plain `CardBody`
 * — registering a second draggable with the same id breaks drop detection. */
function OsCard({
  os,
  draggable,
  onOpen,
  className,
}: {
  os: OrdemServicoSummary;
  draggable: boolean;
  onOpen?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: os.id, disabled: !draggable });
  return (
    <div
      ref={setNodeRef}
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
      onClick={onOpen}
      title={
        draggable
          ? `${fmtOsNumero(os.numero)} · ${os.clienteNome}${os.checklistNome ? ` · ${os.checklistNome}` : ""} — ${t("agenda.dragHint")}`
          : `${fmtOsNumero(os.numero)} · ${t("agenda.locked")}`
      }
      className={cn("touch-none", isDragging && "opacity-30", className)}
    >
      <CardBody os={os} draggable={draggable} />
    </div>
  );
}

function CardBody({ os, draggable, overlay = false }: { os: OrdemServicoSummary; draggable: boolean; overlay?: boolean }) {
  const { t } = useTranslation();
  const now = useNow(30_000);
  const when = os.agendadaPara ? new Date(os.agendadaPara) : null;
  const active = ACTIVE_STATUSES.includes(os.status);
  const tone = when && active ? countdown(when, now).tone : "neutral";
  return (
    <div
      className={cn(
        "group select-none rounded-lg border bg-background p-2 text-xs shadow-soft transition",
        draggable ? "cursor-grab hover:border-primary/50 active:cursor-grabbing" : "cursor-pointer opacity-60",
        tone === "soon" && "border-atencao/60",
        (tone === "urgent" || tone === "overdue") && "border-nao-conforme/70",
        overlay && "rotate-2 cursor-grabbing shadow-lift ring-2 ring-primary",
      )}
    >
      <div className="flex items-center gap-1.5">
        <span className={cn("size-2 shrink-0 rounded-full", STATUS_DOT[os.status])} />
        <span className="font-mono font-bold tabular-nums">
          {when ? when.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "—"}
        </span>
        <span className="truncate font-mono font-semibold">{os.veiculoPlaca ?? os.veiculoChassi ?? ""}</span>
        {draggable ? (
          <GripVertical className="ml-auto size-3.5 shrink-0 text-muted-foreground opacity-40 group-hover:opacity-100" />
        ) : (
          <Lock className="ml-auto size-3 shrink-0 text-muted-foreground" />
        )}
      </div>
      <p className="mt-0.5 truncate text-muted-foreground">{os.clienteNome}</p>
      {!active && <p className="mt-0.5 text-[10px] font-semibold text-muted-foreground">{t(`status.${os.status}`)}</p>}
    </div>
  );
}
