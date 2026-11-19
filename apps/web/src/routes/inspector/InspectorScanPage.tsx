import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ScanLine } from "lucide-react";
import { WorkOrderQr } from "@inspev/schema";
import { claimOrdem, ApiError } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

// The native BarcodeDetector API isn't available everywhere (notably Safari),
// so this page falls back to a manual OS-id field rather than a broken camera.
declare global {
  interface Window {
    BarcodeDetector?: new (opts: { formats: string[] }) => { detect(source: CanvasImageSource): Promise<{ rawValue: string }[]> };
  }
}

export function InspectorScanPage() {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [manualId, setManualId] = useState("");
  const supported = typeof window !== "undefined" && "BarcodeDetector" in window;

  async function handlePayload(raw: string) {
    let qr: WorkOrderQr;
    try {
      qr = WorkOrderQr.parse(JSON.parse(raw));
    } catch {
      setError("QR inválido. Peça para a recepção mostrar o QR da ordem de serviço.");
      return;
    }
    setClaiming(true);
    setError(null);
    try {
      await claimOrdem(qr.ordemServicoId);
      navigate(`/inspecionar/${qr.ordemServicoId}`);
    } catch (e) {
      setClaiming(false);
      if (e instanceof ApiError && e.status === 409) {
        setError("Esta ordem já foi assumida por outro inspetor.");
      } else {
        setError(e instanceof Error ? e.message : "Não foi possível assumir a ordem.");
      }
    }
  }

  useEffect(() => {
    if (!supported) return;
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new window.BarcodeDetector!({ formats: ["qr_code"] });
        const tick = async () => {
          if (stopped || !videoRef.current || claiming) {
            if (!stopped) raf = requestAnimationFrame(tick);
            return;
          }
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes[0]) {
              void handlePayload(codes[0].rawValue);
              return; // pause scanning while we handle the result
            }
          } catch {
            // transient decode errors are normal mid-frame; keep scanning
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch {
        setError("Não foi possível abrir a câmera. Verifique a permissão do navegador.");
      }
    })();

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, claiming]);

  return (
    <div className="animate-in space-y-6 pb-8">
      <h1 className="font-display text-2xl font-semibold">Escanear QR da ordem</h1>

      {supported ? (
        <Card className="overflow-hidden p-0">
          <div className="relative aspect-square w-full bg-black">
            <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-white/60" />
            {claiming && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm font-medium text-white">
                Assumindo ordem…
              </div>
            )}
          </div>
        </Card>
      ) : (
        <Card className="space-y-3 p-6 text-center">
          <ScanLine className="mx-auto size-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            Não foi possível abrir a câmera de leitura neste navegador — peça para digitar o código da ordem de serviço.
          </p>
          <Input value={manualId} onChange={(e) => setManualId(e.target.value)} placeholder="ID da ordem de serviço" />
          <Button
            className="w-full"
            disabled={!manualId.trim() || claiming}
            onClick={() => void handlePayload(JSON.stringify({ v: 1, ordemServicoId: manualId.trim() }))}
          >
            {claiming ? "Assumindo…" : "Assumir ordem"}
          </Button>
        </Card>
      )}

      {error && (
        <p className="text-center text-sm text-nao-conforme">{error}</p>
      )}

      <Button variant="outline" size="lg" className="w-full" onClick={() => navigate("/minhas-os")}>Cancelar</Button>
    </div>
  );
}
