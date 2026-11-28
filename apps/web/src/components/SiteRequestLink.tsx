import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Globe } from "lucide-react";
import { getSolicitacaoPorOs } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { buttonVariants } from "@/components/ui/button";

/** On an OS that came from a website booking: jump to the driver's uploaded documents. */
export function SiteRequestLink({ osId }: { osId: string }) {
  const { t } = useTranslation();
  const q = useAsync(() => getSolicitacaoPorOs(osId).catch(() => null), [osId]);
  if (!q.data) return null;
  return (
    <Link
      to={`/pedidos-site/${q.data.id}`}
      className={buttonVariants({ variant: "outline", size: "sm" }) + " gap-1.5 font-semibold"}
    >
      <Globe className="size-4" />
      {t("solicitacoes.osLink", { numero: q.data.numero, count: q.data.documentos.length })}
    </Link>
  );
}
