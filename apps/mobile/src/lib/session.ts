import * as SecureStore from "expo-secure-store";

/**
 * The device's pairing session: the long-lived token plus the API base it was
 * paired against (carried in the QR, so the same build works in dev/prod) and
 * who it belongs to. Persisted in the OS keystore via expo-secure-store and
 * mirrored in memory so the API layer can read it synchronously per request.
 *
 * The app is "logged in" exactly when a session exists; clearing it (manual
 * sign-out or a 401 from a revoked/expired token) drops the app back to pairing.
 */
export type Session = {
  apiUrl: string;
  token: string;
  /** `hasSignature`: the admin registered a signature for this inspector (refreshed on every sync). */
  inspector: { id: string; name: string; hasSignature?: boolean };
  expiresAt: string; // ISO; informational — the server slides the real expiry
};

const KEY = "inspev.session";
let current: Session | null = null;

/** Hydrates the in-memory session from the keystore. Call once at startup. */
export async function loadSession(): Promise<Session | null> {
  const raw = await SecureStore.getItemAsync(KEY);
  current = raw ? (JSON.parse(raw) as Session) : null;
  return current;
}

/** Synchronous access for the API layer (valid after loadSession). */
export function getSession(): Session | null {
  return current;
}

export async function setSession(session: Session): Promise<void> {
  current = session;
  await SecureStore.setItemAsync(KEY, JSON.stringify(session));
}

export async function clearSession(): Promise<void> {
  current = null;
  await SecureStore.deleteItemAsync(KEY);
}

/** Refreshes the stored inspector identity (name, registered signature) from `/auth/me`. */
export async function updateSessionInspector(inspector: Session["inspector"]): Promise<void> {
  if (!current) return;
  const prev = current.inspector;
  if (prev.name === inspector.name && prev.hasSignature === inspector.hasSignature) return;
  await setSession({ ...current, inspector: { ...prev, ...inspector } });
}
