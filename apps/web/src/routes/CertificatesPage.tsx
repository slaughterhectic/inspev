import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Download, FileCheck2, Ban } from "lucide-react";
import { CERTIFICATE_TYPE_LABELS } from "@inspev/schema";
import { cancelCertificate, fetchCertificatePdfBlobUrl, listCertificates } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { PdfLinkButton } from "@/components/PdfLinkButton";
import { fmtOsNumero } from "@/lib/utils";
import { useLiveUpdates } from "@/lib/live";

export function CertificatesPage() {
  const { t } = useTranslation();
  const { has } = useSession();
  const { data, loading, error, reload } = useAsync(listCertificates, []);
  useLiveUpdates(reload, ["certificates"]);

  if (!has("certificates.view")) return <p className="text-sm text-muted-foreground">{t("common.noPermission")}</p>;

  async function handleCancel(id: string, numero: number) {
    if (!confirm(t("certificates.cancelConfirm", { numero }))) return;
    try {
      await cancelCertificate(id);
      reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : t("certificates.cancelError"));
    }
  }

  return (
    <div className="animate-in space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("certificates.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("certificates.subtitle")}</p>
      </div>

      {loading && <div className="h-40 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {error && <p className="text-sm text-destructive">{t("common.loadError", { message: error.message })}</p>}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <FileCheck2 className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">{t("certificates.noneYet")}</p>
        </Card>
      )}

      <div className="space-y-2">
        {data?.map((c) => (
          <Card key={c.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-medium">{CERTIFICATE_TYPE_LABELS[c.tipo]} Nº {c.numero}</span>
                <Badge variant={c.status === "ativo" ? "success" : "muted"}>{t(`certificateStatus.${c.status}`)}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                <Link to={`/ordens-servico/${c.ordemServicoId}/laudo`} className="hover:underline">
                  {fmtOsNumero(c.ordemServicoNumero)}
                </Link>
                {" · "}
                {c.veiculoPlaca ?? c.veiculoChassi ?? "—"}
                {c.responsavelTecnicoNome ? ` · ${t("certificates.technicalLeadInline", { name: c.responsavelTecnicoNome })}` : ""}
                {c.validoAte ? ` · ${t("certificates.validUntil", { date: c.validoAte.toLocaleDateString("pt-BR") })}` : ""}
              </p>
            </div>
            {c.pdfPath && (
              <PdfLinkButton
                fetchUrl={() => fetchCertificatePdfBlobUrl(c.id)}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Download />{t("workOrders.downloadPdf")}
              </PdfLinkButton>
            )}
            {has("certificates.issue") && c.status === "ativo" && (
              <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => handleCancel(c.id, c.numero)}>
                <Ban />
                {t("certificates.cancel")}
              </Button>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
