import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import * as Network from "expo-network";
import { UnauthorizedError, type AuthFailure } from "./api";
import { countAttentionResponses, countPendingResponses, nextAttemptAt, retryDelay, retryNow } from "./offline";
import { isOnline, onSyncEvent, refreshWorklist, sync, type SyncResult } from "./sync";
import { subscribeLive } from "./live";
import { ensureNotificationPermission, registerForPush } from "./notifications";
import { useDialog } from "../components/ui/AppDialog";
import type { OrdemServicoSummary } from "@inspev/schema";

export type SyncState = {
  /** Inspections on the phone not yet confirmed by the server (incl. refused ones). */
  pending: number;
  /** Of those, refused by the server — waiting for the inspector to decide. */
  attention: number;
  online: boolean;
  syncing: boolean;
  /** Outcome of the last completed push, so the UI can report failures. */
  lastResult: SyncResult | null;
  /** When the next automatic attempt will run (null = none scheduled). */
  nextRetryAt: Date | null;
  /** Push the queue now. `force` ignores the back-off wait ("Enviar agora"). */
  runSync: (opts?: { force?: boolean }) => Promise<void>;
  refresh: () => Promise<void>;
  /** Live change stream connected (assignments appear without a manual sync). */
  live: boolean;
  /** Bumped after every live worklist refresh or queue change, so screens reload. */
  worklistVersion: number;
};

/**
 * Shared sync state for the screens. The queue sends **by itself**:
 * - when the connection comes back (network listener) — immediately;
 * - when the app returns to the foreground;
 * - on a retry timer while something is waiting: 30 s, 1, 2, 5 min, then every
 *   5 min with no end. It never gives up on a temporary failure; only a server
 *   refusal stops it ("Precisa de atenção").
 * All triggers go through `sync()`, which is single-flight.
 *
 * `onUnauthorized` fires when the device token is rejected (revoked/expired),
 * with the reason so the caller can explain why: the queued data is left intact
 * and the app drops back to pairing.
 */
export function useSync(onUnauthorized?: (reason: AuthFailure) => void): SyncState {
  const [pending, setPending] = useState(0);
  const [attention, setAttention] = useState(0);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<SyncResult | null>(null);
  const [nextRetryAt, setNextRetryAt] = useState<Date | null>(null);
  const [worklistVersion, setWorklistVersion] = useState(0);
  const dialog = useDialog();
  const toastRef = useRef(dialog.toast);
  toastRef.current = dialog.toast;
  const unauthorizedRef = useRef(onUnauthorized);
  unauthorizedRef.current = onUnauthorized;
  /** Consecutive syncs that failed before reaching the queue (server unreachable). */
  const failStreak = useRef(0);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runSyncRef = useRef<(opts?: { force?: boolean }) => Promise<void>>(async () => {});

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

  /** Re-arm the retry timer for the earliest due inspection (or the failure back-off). */
  const schedule = useCallback(async () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = null;
    let at = await nextAttemptAt();
    if (at && failStreak.current > 0) {
      // The server couldn't be reached at all: back off as a whole.
      const backoff = new Date(Date.now() + retryDelay(failStreak.current));
      if (at < backoff) at = backoff;
    }
    setNextRetryAt(at);
    if (!at) return;
    const wait = Math.max(at.getTime() - Date.now(), 1_000);
    retryTimer.current = setTimeout(() => {
      retryTimer.current = null;
      if (AppState.currentState === "active") void runSyncRef.current();
    }, wait);
  }, []);

  const refresh = useCallback(async () => {
    setPending(await countPendingResponses());
    setAttention(await countAttentionResponses());
    setOnline(await isOnline());
  }, []);

  const runSync = useCallback(
    async (opts: { force?: boolean } = {}) => {
      setSyncing(true);
      try {
        if (opts.force) await retryNow();
        const result = await sync({ force: opts.force });
        // null = no connection: back off (the network listener fires the
        // moment it returns, so this only paces the fallback timer).
        failStreak.current = result ? 0 : failStreak.current + 1;
        if (result) {
          setLastResult(result);
          announce(result.newOrdens);
        }
      } catch (e) {
        if (e instanceof UnauthorizedError) {
          unauthorizedRef.current?.(e.reason);
        } else {
          failStreak.current += 1;
          // A pre-push failure (verify/pull, often a network error that never
          // reached the API) would otherwise vanish silently — record it so the
          // banner shows *why* the queue isn't draining.
          setLastResult({ synced: 0, failed: 1, refused: 0, error: e instanceof Error ? e.message : String(e) });
        }
      } finally {
        setSyncing(false);
        setWorklistVersion((v) => v + 1);
        await refresh();
        await schedule();
      }
    },
    [refresh, announce, schedule],
  );
  runSyncRef.current = runSync;

  useEffect(() => {
    void runSync();
    return () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    };
  }, [runSync]);

  // Connection came back → send right away (don't wait for the retry timer).
  useEffect(() => {
    let wasOnline: boolean | null = null;
    const sub = Network.addNetworkStateListener((s) => {
      const now = Boolean(s.isConnected && s.isInternetReachable !== false);
      setOnline(now);
      if (now && wasOnline === false) {
        failStreak.current = 0;
        void runSyncRef.current({ force: true });
      }
      wasOnline = now;
    });
    return () => sub.remove();
  }, []);

  // The queue changed outside this hook (submit, refusal, reopen) → recount.
  useEffect(
    () =>
      onSyncEvent("queueChanged", () => {
        void refresh();
        setWorklistVersion((v) => v + 1);
      }),
    [refresh],
  );

  useEffect(() => onSyncEvent("notice", (message) => toastRef.current(message, "warning")), []);

  // ---- Live updates: server push while the app is in the foreground ----
  const [live, setLive] = useState(false);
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
    const onAppState = (state: string) => {
      if (state === "active") {
        start();
        // Back in the foreground: send anything still waiting.
        void countPendingResponses().then((n) => {
          if (n > 0) void runSyncRef.current();
        });
      } else {
        stop();
      }
    };
    if (AppState.currentState === "active") start();
    const sub = AppState.addEventListener("change", onAppState);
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

  return { pending, attention, online, syncing, lastResult, nextRetryAt, runSync, refresh, live, worklistVersion };
}
