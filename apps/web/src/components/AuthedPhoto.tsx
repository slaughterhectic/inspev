import { useEffect, useState } from "react";
import { fetchPhotoBlobUrl } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Renders a protected inspection photo. A plain `<img src>` to the API can't
 * carry the session/device auth header, so this fetches it as a blob first
 * (see `fetchPhotoBlobUrl`) and shows a neutral placeholder while loading or
 * on failure, instead of a permanently broken image icon.
 */
export function AuthedPhoto({
  responseId,
  questionId,
  file,
  alt,
  className,
}: {
  responseId: string;
  questionId: string;
  file: string;
  alt: string;
  className?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    setUrl(null);
    setFailed(false);
    fetchPhotoBlobUrl(responseId, questionId, file)
      .then((u) => {
        if (!active) {
          URL.revokeObjectURL(u);
          return;
        }
        objectUrl = u;
        setUrl(u);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [responseId, questionId, file]);

  if (failed) {
    return (
      <div className={cn(className, "flex items-center justify-center bg-muted text-xs text-muted-foreground")}>
        Erro
      </div>
    );
  }
  if (!url) {
    return <div className={cn(className, "animate-pulse bg-muted")} />;
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block">
      <img src={url} alt={alt} className={className} />
    </a>
  );
}
