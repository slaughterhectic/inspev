import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { UnauthorizedError, type AuthFailure } from "./api";
import { countPendingResponses } from "./offline";
import { isOnline, refreshWorklist, sync, type SyncResult } from "./sync";
import { subscribeLive } from "./live";
import { ensureNotificationPermission, registerForPush } from "./notifications";
import { useDialog } from "../components/ui/AppDialog";
import type { OrdemServicoSummary } from "@inspev/schema";

export type SyncState = {
  pending: number;
  online: boolean;
  syncing: boolean;
  /** Outcome of the last completed push, so the UI can report failures. */
  lastResult: SyncResult | null;
  runSync: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Live change stream connected (assignments appear without a manual sync). */
  live: boolean;
  /** Bumped after every live worklist refresh, so screens reload the cache. */
  worklistVersion: number;
};

/**
 * Shared sync state for the screens: how many inspections are queued, whether
 * we're online, and a trigger that pushes the queue + refreshes templates.
 * Runs once on mount so the app self-syncs whenever it's opened with signal.
 *
 * `onUnauthorized` fires when the device token is rejected (revoked/expired),
 * with the reason so the caller can explain why: the queued data is left intact
 * and the app drops back to pairing.
 */
export function useSync(onUnauthorized?: (reason: AuthFailure) => void): SyncState {
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<SyncResult | null>(null);
  const dialog = useDialog();
  const toastRef = useRef(dialog.toast);
  toastRef.current = dialog.toast;
  const announce = useCallback((fresh: OrdemServicoSummary[] | undefined) => {
    if (!fresh?.length) return;
    const first = fresh[0]!;
    toastRef.current(
      fresh.length === 1
        ? `Nova OS Nº ${String(first.numero).padStart(6, "0")} · ${first.veiculoPlaca || first.veiculoChassi || first.clienteNome}`
        : `${fresh.length} novas ordens de serviço atribuídas`,
      "info",
    );
  }, []);

  // Ask once for notification permission (new-OS alerts and schedule reminders).
  useEffect(() => {
    void ensureNotificationPermission()
      .then((ok) => (ok ? registerForPush() : undefined))
      .catch(() => {});
  }, []);

  const refresh = useCallback(async () => {
    setPending(await countPendingResponses());
    setOnline(await isOnline());
  }, []);

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await sync();
      if (result) {
        setLastResult(result);
        announce(result.newOrdens);
      }
    } catch (e) {
      if (e instanceof UnauthorizedError) {
        onUnauthorized?.(e.reason);
      } else {
        // A pre-push failure (verify/pull, often a network error that never
        // reached the API) would otherwise vanish silently — record it so the
        // SyncBanner shows *why* the queue isn't draining.
        setLastResult({ synced: 0, failed: 1, error: e instanceof Error ? e.message : String(e) });
      }
    } finally {
      setSyncing(false);
      await refresh();
    }
  }, [refresh, onUnauthorized, announce]);

  useEffect(() => {
    void runSync();
  }, [runSync]);

  // ---- Live updates: server push while the app is in the foreground ----
  const [live, setLive] = useState(false);
  const [worklistVersion, setWorklistVersion] = useState(0);
  const unauthorizedRef = useRef(onUnauthorized);
  unauthorizedRef.current = onUnauthorized;
  const refreshing = useRef(false);

  const liveRefresh = useCallback(async () => {
    if (refreshing.current || !(await isOnline())) return;
    refreshing.current = true;
    try {
      announce(await refreshWorklist());
      setWorklistVersion((v) => v + 1);
    } catch (e) {
      if (e instanceof UnauthorizedError) unauthorizedRef.current?.(e.reason);
    } finally {
      refreshing.current = false;
    }
  }, [announce]);

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let debounce: ReturnType<typeof setTimeout> | null = null;
    const onChange = (resources: string[]) => {
      if (resources.length > 0 && !resources.some((r) => r === "ordens-servico" || r === "checklists")) return;
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(() => void liveRefresh(), 400);
    };
    const start = () => {
      if (unsubscribe) return;
      unsubscribe = subscribeLive({ onChange, onStatus: setLive });
      void liveRefresh(); // catch up on anything missed while backgrounded
    };
    const stop = () => {
      unsubscribe?.();
      unsubscribe = null;
    };
    if (AppState.currentState === "active") start();
    const sub = AppState.addEventListener("change", (state) => (state === "active" ? start() : stop()));
    // Safety net if the stream is down (e.g. a proxy dropped it): poll slowly.
    const poll = setInterval(() => {
      if (AppState.currentState === "active" && !unsubscribe) void liveRefresh();
    }, 60_000);
    return () => {
      sub.remove();
      clearInterval(poll);
      if (debounce) clearTimeout(debounce);
      stop();
    };
  }, [liveRefresh]);

  return { pending, online, syncing, lastResult, runSync, refresh, live, worklistVersion };
}
