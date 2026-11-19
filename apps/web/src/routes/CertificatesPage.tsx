import { Link } from "react-router-dom";
import { Download, FileCheck2, Ban } from "lucide-react";
import { CERTIFICATE_TYPE_LABELS } from "@inspev/schema";
import { cancelCertificate, certificatePdfUrl, listCertificates } from "@/lib/api";
import { useAsync } from "@/hooks/useAsync";
import { useSession } from "@/lib/session";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtOsNumero } from "@/lib/utils";

export function CertificatesPage() {
  const { has } = useSession();
  const { data, loading, error, reload } = useAsync(listCertificates, []);

  if (!has("certificates.view")) return <p className="text-sm text-muted-foreground">Sem permissão para ver certificados.</p>;

  async function handleCancel(id: string, numero: number) {
    if (!confirm(`Cancelar o certificado Nº ${numero}? O número permanece reservado — não é excluído, apenas marcado como cancelado.`)) return;
    try {
      await cancelCertificate(id);
      reload();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Falha ao cancelar.");
    }
  }

  return (
    <div className="animate-in space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Certificados</h1>
        <p className="mt-1 text-sm text-muted-foreground">CSV, CIV e CIPP emitidos — numerados em sequência, nunca reutilizados.</p>
      </div>

      {loading && <div className="h-40 animate-pulse rounded-xl border border-border/70 bg-muted/40" />}
      {error && <p className="text-sm text-destructive">Falha ao carregar: {error.message}</p>}

      {data && data.length === 0 && (
        <Card className="flex flex-col items-center gap-3 px-6 py-16 text-center">
          <FileCheck2 className="size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Nenhum certificado emitido ainda.</p>
        </Card>
      )}

      <div className="space-y-2">
        {data?.map((c) => (
          <Card key={c.id} className="flex flex-wrap items-center gap-4 p-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-medium">{CERTIFICATE_TYPE_LABELS[c.tipo]} Nº {c.numero}</span>
                <Badge variant={c.status === "ativo" ? "success" : "muted"}>{c.status}</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                <Link to={`/ordens-servico/${c.ordemServicoId}/laudo`} className="hover:underline">
                  {fmtOsNumero(c.ordemServicoNumero)}
                </Link>
                {" · "}
                {c.veiculoPlaca ?? c.veiculoChassi ?? "—"}
                {c.responsavelTecnicoNome ? ` · RT: ${c.responsavelTecnicoNome}` : ""}
                {c.validoAte ? ` · válido até ${c.validoAte.toLocaleDateString("pt-BR")}` : ""}
              </p>
            </div>
            {c.pdfPath && (
              <a href={certificatePdfUrl(c.id)} target="_blank" rel="noreferrer">
                <Button variant="outline" size="sm"><Download />Baixar PDF</Button>
              </a>
            )}
            {has("certificates.issue") && c.status === "ativo" && (
              <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" onClick={() => handleCancel(c.id, c.numero)}>
                <Ban />
                Cancelar
              </Button>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
