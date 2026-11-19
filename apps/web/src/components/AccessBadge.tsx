import type { InspectorAccessStatus } from "@inspev/schema";
import { Badge } from "@/components/ui/badge";

const MAP: Record<InspectorAccessStatus, { label: string; variant: "success" | "warning" | "danger" | "muted" }> = {
  active: { label: "Acesso ativo", variant: "success" },
  pending: { label: "Aguardando QR", variant: "warning" },
  revoked: { label: "Revogado", variant: "danger" },
  none: { label: "Sem acesso", variant: "muted" },
};

export function AccessBadge({ status }: { status: InspectorAccessStatus }) {
  const { label, variant } = MAP[status];
  return <Badge variant={variant}>{label}</Badge>;
}
