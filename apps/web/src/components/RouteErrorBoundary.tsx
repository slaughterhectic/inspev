import { useRouteError, isRouteErrorResponse, useNavigate } from "react-router-dom";
import { AlertTriangle, RefreshCw, Home } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export function RouteErrorBoundary() {
  const error = useRouteError();
  const navigate = useNavigate();

  let message = "Ocorreu um erro inesperado na aplicação.";
  let detail: string | undefined;

  if (isRouteErrorResponse(error)) {
    message = `${error.status} ${error.statusText}`;
    detail = typeof error.data === "string" ? error.data : error.data?.message;
  } else if (error instanceof Error) {
    message = error.message;
    detail = error.stack;
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Card className="w-full max-w-lg space-y-5 p-6 text-center border-destructive/30 bg-destructive/[0.02]">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <AlertTriangle className="size-7" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-semibold tracking-tight">Ops! Algo deu errado</h2>
          <p className="text-sm text-muted-foreground">{message}</p>
        </div>

        {detail && (
          <pre className="max-h-40 overflow-auto rounded-lg bg-muted/60 p-3 text-left font-mono text-xs text-muted-foreground">
            {detail}
          </pre>
        )}

        <div className="flex justify-center gap-3 pt-2">
          <Button variant="outline" onClick={() => window.location.reload()}>
            <RefreshCw className="size-4" />
            Recarregar página
          </Button>
          <Button onClick={() => navigate("/")}>
            <Home className="size-4" />
            Ir para o início
          </Button>
        </div>
      </Card>
    </div>
  );
}
