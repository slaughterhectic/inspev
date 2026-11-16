import { useCallback, useEffect, useState } from "react";
import { clearSession, getSession, loadSession, type Session } from "./session";

/**
 * App-level pairing state. Hydrates the stored session once at startup; the app
 * shows the pairing screen while `session` is null and the main UI once paired.
 * `refresh` re-reads the in-memory session (after pairing); `signOut` drops it.
 */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void loadSession().then((s) => {
      setSession(s);
      setReady(true);
    });
  }, []);

  const refresh = useCallback(() => setSession(getSession()), []);
  const signOut = useCallback(async () => {
    await clearSession();
    setSession(null);
  }, []);

  return { ready, session, refresh, signOut };
}
