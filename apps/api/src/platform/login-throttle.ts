import { ValidationError } from "./http";

/**
 * In-memory failed-login throttle, keyed by the attempted email. `hallas`'s
 * `/session/login`-equivalent had none — unthrottled password guessing is a
 * real gap for anything calling itself "proper user management." In-memory is
 * fine for a single API process (today's deployment shape); move this to a
 * DB-backed table first if the API ever runs as more than one instance.
 */
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60_000;
const LOCKOUT_MS = 15 * 60_000;

type Entry = { failures: number; windowStartedAt: number; lockedUntil: number | null };

const attempts = new Map<string, Entry>();

function keyFor(email: string): string {
  return email.trim().toLowerCase();
}

/** Throws if this email is currently locked out from logging in. */
export function assertLoginAllowed(email: string): void {
  const entry = attempts.get(keyFor(email));
  if (!entry?.lockedUntil) return;
  if (Date.now() < entry.lockedUntil) {
    const minutes = Math.ceil((entry.lockedUntil - Date.now()) / 60_000);
    throw new ValidationError(
      `Muitas tentativas de login. Tente novamente em ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`,
    );
  }
  attempts.delete(keyFor(email)); // lockout expired — start clean
}

export function recordLoginFailure(email: string): void {
  const key = keyFor(email);
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || now - entry.windowStartedAt > WINDOW_MS) {
    attempts.set(key, { failures: 1, windowStartedAt: now, lockedUntil: null });
    return;
  }
  entry.failures += 1;
  if (entry.failures >= MAX_ATTEMPTS) entry.lockedUntil = now + LOCKOUT_MS;
}

export function recordLoginSuccess(email: string): void {
  attempts.delete(keyFor(email));
}
