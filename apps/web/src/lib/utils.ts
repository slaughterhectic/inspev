import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { OrdemServicoStatus } from "@inspec/schema";
import type { BadgeProps } from "@/components/ui/badge";

/** shadcn's class combiner: merge conditional classes, dedupe Tailwind conflicts. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Badge tone for each OS status — shared by the list and the editor header. */
export const OS_STATUS_VARIANT: Record<OrdemServicoStatus, BadgeProps["variant"]> = {
  rascunho: "outline",
  aberta: "secondary",
  atribuida: "default",
  em_inspecao: "warning",
  reprovada: "danger",
  aprovada: "success",
  emitida: "success",
  entregue: "muted",
  cancelada: "muted",
};

/** Formats a sequential OS number for display, e.g. 123 → "OS Nº 000123". */
export function fmtOsNumero(numero: number): string {
  return `OS Nº ${String(numero).padStart(6, "0")}`;
}

/** Formats an 11-digit CPF as 000.000.000-00 for display; returns the input unchanged if it isn't 11 digits. */
export function formatCpf(cpf: string): string {
  const digits = cpf.replace(/\D/g, "");
  if (digits.length !== 11) return cpf;
  return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
}

/**
 * Live mask for a CPF/CNPJ as the user types: ≤11 digits → CPF (000.000.000-00),
 * more → CNPJ (00.000.000/0000-00). Partial input is masked progressively.
 */
export function formatCpfCnpj(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
  }
  return d
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

/** Live mask for a Brazilian plate: uppercase, strip separators, cap at 7 chars. */
export function formatPlateInput(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 7);
}
