import { useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * A "download/view PDF" action that fetches the file with the normal auth
 * header first and opens the resulting blob URL — a plain `<a href>` to
 * these endpoints can't carry the session/device header, so it always came
 * back "Missing session" once this ran against anything but a same-origin
 * dev server that happened to already hold the header some other way.
 * Renders as a `<button>` styled to drop into the same spot an `<a>` held.
 */
export function PdfLinkButton({
  fetchUrl,
  children,
  className,
  title,
}: {
  fetchUrl: () => Promise<string>;
  children: React.ReactNode;
  className?: string;
  title?: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setLoading(true);
    setError(null);
    try {
      const url = await fetchUrl();
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao abrir o PDF.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={handleClick} disabled={loading} className={className} title={title}>
        {loading ? <Loader2 className="size-4 animate-spin" /> : children}
      </button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}
