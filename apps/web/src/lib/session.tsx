import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Permission, SessionInfo } from "@inspev/schema";
import * as api from "./api";

type SessionContextValue = {
  session: SessionInfo | null;
  loading: boolean;
  /** True once the Inspector/Responsável Técnico persona should get the simple
   * wizard shell instead of the admin-dense one — determined by the web account
   * being linked to a field inspector identity, not by a permission name. */
  isInspectorMode: boolean;
  has: (permission: Permission) => boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!api.getSessionToken()) {
      setLoading(false);
      return;
    }
    api
      .getSession()
      .then(setSession)
      .catch(() => api.setSessionToken(null))
      .finally(() => setLoading(false));
  }, []);

  async function login(email: string, password: string) {
    const { token, ...info } = await api.login({ email, password });
    api.setSessionToken(token);
    setSession(info);
  }

  async function logout() {
    try {
      await api.logout();
    } finally {
      api.setSessionToken(null);
      setSession(null);
    }
  }

  const value: SessionContextValue = {
    session,
    loading,
    isInspectorMode: session?.user.inspectorId != null,
    has: (permission) => session?.permissions.includes(permission) ?? false,
    login,
    logout,
  };

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within SessionProvider");
  return ctx;
}
