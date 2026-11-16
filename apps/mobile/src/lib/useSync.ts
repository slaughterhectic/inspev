import { useCallback, useEffect, useState } from "react";
import { UnauthorizedError, type AuthFailure } from "./api";
import { countPendingResponses } from "./offline";
import { isOnline, sync, type SyncResult } from "./sync";

export type SyncState = {
  pending: number;
  online: boolean;
  syncing: boolean;
  /** Outcome of the last completed push, so the UI can report failures. */
  lastResult: SyncResult | null;
  runSync: () => Promise<void>;
  refresh: () => Promise<void>;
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

  const refresh = useCallback(async () => {
    setPending(await countPendingResponses());
    setOnline(await isOnline());
  }, []);

  const runSync = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await sync();
      if (result) setLastResult(result);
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
  }, [refresh, onUnauthorized]);

  useEffect(() => {
    void runSync();
  }, [runSync]);

  return { pending, online, syncing, lastResult, runSync, refresh };
}
