import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import SignaturePad from "signature_pad";
import { Eraser, PenLine, Upload } from "lucide-react";
import type { SignatureDrawing } from "@inspev/schema";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

/**
 * Capture a signature by drawing (open-source `signature_pad`, MIT) or by
 * uploading a scanned/photographed one. Either way the result is a trimmed,
 * transparent PNG data URI — ready for the laudo PDF.
 */

const MAX_W = 900;
const MAX_H = 320;

/** Crops a canvas to its non-transparent pixels (plus a small margin). */
function trimCanvas(src: HTMLCanvasElement): HTMLCanvasElement | null {
  const ctx = src.getContext("2d")!;
  const { width, height } = src;
  const data = ctx.getImageData(0, 0, width, height).data;
  let top = height, left = width, right = -1, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 16) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) return null;
  const pad = 6;
  left = Math.max(0, left - pad);
  top = Math.max(0, top - pad);
  right = Math.min(width - 1, right + pad);
  bottom = Math.min(height - 1, bottom + pad);
  const out = document.createElement("canvas");
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext("2d")!.drawImage(src, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function toDrawing(canvas: HTMLCanvasElement): SignatureDrawing | null {
  const trimmed = trimCanvas(canvas);
  if (!trimmed) return null;
  return { image: trimmed.toDataURL("image/png"), width: trimmed.width, height: trimmed.height };
}

/** Loads an uploaded image, downsizes it and turns paper-white into transparency. */
async function fromFile(file: File): Promise<SignatureDrawing | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, MAX_W / img.width, MAX_H / img.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = frame.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
      // Light paper → transparent; ink keeps its colour with alpha by darkness.
      d[i + 3] = lum > 200 ? 0 : Math.min(255, Math.round((255 - lum) * 1.6));
    }
    ctx.putImageData(frame, 0, 0);
    return toDrawing(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function SignatureCapture({
  onConfirm,
  onCancel,
  confirmLabel,
  busy = false,
}: {
  onConfirm: (drawing: SignatureDrawing) => void;
  onCancel?: () => void;
  confirmLabel?: string;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePad | null>(null);
  const [empty, setEmpty] = useState(true);
  const [uploaded, setUploaded] = useState<SignatureDrawing | null>(null);
  const [tab, setTab] = useState<"draw" | "upload">("draw");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || tab !== "draw") return;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    canvas.width = canvas.offsetWidth * ratio;
    canvas.height = canvas.offsetHeight * ratio;
    canvas.getContext("2d")!.scale(ratio, ratio);
    const pad = new SignaturePad(canvas, { penColor: "#0b2a6b", minWidth: 0.8, maxWidth: 2.6 });
    pad.addEventListener("endStroke", () => setEmpty(pad.isEmpty()));
    padRef.current = pad;
    setEmpty(true);
    return () => pad.off();
  }, [tab]);

  function confirm() {
    setError(null);
    if (tab === "upload") {
      if (uploaded) onConfirm(uploaded);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || padRef.current?.isEmpty()) return;
    const drawing = toDrawing(canvas);
    if (drawing) onConfirm(drawing);
  }

  return (
    <div className="space-y-3">
      <Tabs value={tab} onValueChange={(v) => setTab(v as "draw" | "upload")}>
        <TabsList>
          <TabsTrigger value="draw"><PenLine className="size-4" />{t("signature.draw")}</TabsTrigger>
          <TabsTrigger value="upload"><Upload className="size-4" />{t("signature.upload")}</TabsTrigger>
        </TabsList>
        <TabsContent value="draw" className="mt-3">
          <div className="relative overflow-hidden rounded-lg border border-border bg-white">
            <canvas ref={canvasRef} className="block h-44 w-full touch-none" />
            <div className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-dashed border-slate-300" />
            {empty && (
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">
                {t("signature.drawHere")}
              </span>
            )}
          </div>
        </TabsContent>
        <TabsContent value="upload" className="mt-3 space-y-2">
          <label className="flex h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-white text-sm text-slate-500 hover:border-primary">
            {uploaded?.image ? (
              <img src={uploaded.image} alt="" className="max-h-36 max-w-[90%] object-contain" />
            ) : (
              <>
                <Upload className="size-5" />
                {t("signature.uploadHint")}
              </>
            )}
            <input
              type="file"
              accept="image/png,image/jpeg"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setError(null);
                const d = await fromFile(file).catch(() => null);
                if (!d) setError(t("signature.uploadError"));
                setUploaded(d);
              }}
            />
          </label>
        </TabsContent>
      </Tabs>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {tab === "draw" && (
          <Button type="button" variant="ghost" size="sm" onClick={() => { padRef.current?.clear(); setEmpty(true); }}>
            <Eraser className="size-4" />
            {t("signature.clear")}
          </Button>
        )}
        {onCancel && (
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>{t("common.cancel")}</Button>
        )}
        <Button type="button" size="sm" disabled={busy || (tab === "draw" ? empty : !uploaded)} onClick={confirm}>
          {busy ? t("common.saving") : (confirmLabel ?? t("signature.confirm"))}
        </Button>
      </div>
    </div>
  );
}

/** Renders a stored signature (image or SVG path) on a light chip. */
export function SignatureView({ sig, className }: { sig: SignatureDrawing; className?: string }) {
  return (
    <div className={`flex h-20 items-center justify-center rounded-lg bg-white px-3 ${className ?? ""}`}>
      {sig.image ? (
        <img src={sig.image} alt="" className="max-h-16 max-w-full object-contain" />
      ) : sig.path ? (
        <svg viewBox={`0 0 ${sig.width} ${sig.height}`} className="h-16 w-full">
          <path d={sig.path} stroke="#0b2a6b" strokeWidth={Math.max(sig.width, sig.height) / 120} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : null}
    </div>
  );
}
