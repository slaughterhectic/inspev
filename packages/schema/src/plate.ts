import { z } from "zod";

/**
 * Brazilian licence plates, both layouts that circulate today:
 *   • old (pre-2018):  LLLNNNN   e.g. ABC1234
 *   • Mercosul:        LLLNLNN   e.g. ABC1D23
 * The two differ only in the 5th character (digit vs letter), so a single
 * pattern over the normalized (uppercase, no separators) form covers both.
 */
export const BRAZIL_PLATE_REGEX = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;

/** Strip everything but A–Z/0–9 and uppercase — what the regex expects. */
export function normalizePlate(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidPlate(input: string): boolean {
  return BRAZIL_PLATE_REGEX.test(normalizePlate(input));
}

/** Strict plate validator for inbound data — normalizes, then enforces format. */
export const VehiclePlate = z
  .string()
  .transform(normalizePlate)
  .pipe(z.string().regex(BRAZIL_PLATE_REGEX, "Placa inválida (use ABC1234 ou ABC1D23)"));
export type VehiclePlate = z.infer<typeof VehiclePlate>;

/**
 * Chassis / VIN — the identifier for a vehicle that arrives without a plate
 * (e.g. a brand-new truck). Kept deliberately lenient: uppercase, alphanumerics
 * only, 11–17 chars, so atypical or imported chassis aren't rejected in the
 * field. (A strict ISO 3779 VIN is exactly 17 chars without I/O/Q.)
 */
export function normalizeChassis(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidChassis(input: string): boolean {
  return /^[A-Z0-9]{11,17}$/.test(normalizeChassis(input));
}

export const VehicleChassis = z
  .string()
  .transform(normalizeChassis)
  .pipe(z.string().regex(/^[A-Z0-9]{11,17}$/, "Chassi inválido (11 a 17 caracteres)"));
export type VehicleChassis = z.infer<typeof VehicleChassis>;

/**
 * Human label for a vehicle: its plate when present, otherwise its chassis.
 * A response must carry at least one, so the "—" fallback is only for
 * transitional/legacy rows.
 */
export function vehicleLabel(v: {
  vehiclePlate?: string | null;
  vehicleChassis?: string | null;
}): string {
  return v.vehiclePlate || v.vehicleChassis || "—";
}
