import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bell, BellOff, BellRing } from "lucide-react";
import type { OrdemServicoSummary } from "@inspev/schema";
import { listAssignedOrdens, listOrdens } from "@/lib/api";
import { useLiveUpdates } from "@/lib/live";
import { beep, notificationsSupported, useWorkOrderAlerts } from "@/lib/alerts";
import { useSession } from "@/lib/session";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

/**
 * Invisible watcher mounted once per shell: keeps a live copy of the work
 * orders and raises scheduled-time / new / finished alerts (browser
 * notification + beep + in-app toast).
 */
export function WorkOrderAlerts() {
  const { isInspectorMode, has } = useSession();
  const { toast } = useToast();
  const [ordens, setOrdens] = useState<OrdemServicoSummary[] | null>(null);
  const canSee = isInspectorMode || has("os.view");

  const load = useCallback(() => {
    if (!canSee) return;
    (isInspectorMode ? listAssignedOrdens() : listOrdens()).then(setOrdens).catch(() => {});
  }, [canSee, isInspectorMode]);

  useEffect(load, [load]);
  useLiveUpdates(load, ["ordens-servico", "responses"]);

  useWorkOrderAlerts(ordens, {
    notifyNew: isInspectorMode,
    notifyFinished: !isInspectorMode,
    onAlert: (msg, tone) => toast(msg, tone === "warning" || tone === "info" ? "info" : tone),
  });
  return null;
}

/** Bell button: asks for browser-notification permission and shows its state. */
export function NotificationToggle({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">(() =>
    notificationsSupported() ? Notification.permission : "unsupported",
  );
  if (perm === "unsupported") return null;

  const Icon = perm === "granted" ? BellRing : perm === "denied" ? BellOff : Bell;
  const label =
    perm === "granted" ? t("alerts.enabled") : perm === "denied" ? t("alerts.blocked") : t("alerts.enable");

  return (
    <button
      type="button"
      title={perm === "denied" ? t("alerts.blockedHint") : label}
      disabled={perm !== "default"}
      onClick={async () => {
        const result = await Notification.requestPermission();
        setPerm(result);
        if (result === "granted") beep();
      }}
      className={cn(
        "inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
        perm === "default" && "bg-primary/15 text-primary hover:bg-primary/25",
        perm === "granted" && "text-conforme",
        perm === "denied" && "text-muted-foreground",
      )}
    >
      <Icon className={cn("size-4", perm === "default" && "animate-pulse")} />
      {!compact && label}
    </button>
  );
}
