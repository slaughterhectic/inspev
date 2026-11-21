import { SCHEMA_VERSION, SCHEMA_VERSION_HEADER } from "@inspev/schema";
import { getSession } from "./session";

/**
 * Live change feed for the phone: the API's `/events` Server-Sent Events
 * stream, read with XMLHttpRequest because React Native has no EventSource and
 * its `fetch` can't stream a body — RN's XHR does deliver the body
 * incrementally via `onprogress`. The stream only says *which* resources
 * changed ("ordens-servico", …); the caller decides what to refetch.
 *
 * Reconnects with backoff; recycles the connection every few minutes so the
 * accumulated `responseText` never grows unbounded.
 */

type Handlers = {
  onChange: (resources: string[]) => void;
  onStatus?: (live: boolean) => void;
};

const RECYCLE_MS = 5 * 60_000;

export function subscribeLive({ onChange, onStatus }: Handlers): () => void {
  let xhr: XMLHttpRequest | null = null;
  let stopped = false;
  let retryMs = 2_000;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let recycleTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimers = () => {
    if (retryTimer) clearTimeout(retryTimer);
    if (recycleTimer) clearTimeout(recycleTimer);
    retryTimer = recycleTimer = null;
  };

  const scheduleReconnect = () => {
    onStatus?.(false);
    if (stopped || retryTimer) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connect();
    }, retryMs);
    retryMs = Math.min(retryMs * 2, 60_000);
  };

  function connect() {
    if (stopped) return;
    const session = getSession();
    if (!session) return scheduleReconnect();

    const req = new XMLHttpRequest();
    xhr = req;
    let seen = 0;
    let buffer = "";

    req.open("GET", `${session.apiUrl}/events`);
    req.setRequestHeader("Accept", "text/event-stream");
    req.setRequestHeader("Authorization", `Bearer ${session.token}`);
    req.setRequestHeader(SCHEMA_VERSION_HEADER, SCHEMA_VERSION);

    req.onprogress = () => {
      const text = req.responseText ?? "";
      buffer += text.slice(seen);
      seen = text.length;
      // SSE frames are separated by a blank line.
      let sep: number;
      while ((sep = buffer.indexOf("\n\n")) >= 0) {
        const frame = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        let event = "message";
        let data = "";
        for (const line of frame.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (event === "ready") {
          retryMs = 2_000;
          onStatus?.(true);
        } else if (event === "change") {
          try {
            onChange((JSON.parse(data) as { resources?: string[] }).resources ?? []);
          } catch {
            onChange([]);
          }
        }
      }
    };

    req.onreadystatechange = () => {
      if (req.readyState !== XMLHttpRequest.DONE || xhr !== req) return;
      xhr = null;
      // 401 = token revoked/expired: the regular sync surfaces that and locks
      // the app; keep retrying slowly in case the session is restored.
      if (req.status === 401) retryMs = 60_000;
      scheduleReconnect();
    };

    req.send();

    if (recycleTimer) clearTimeout(recycleTimer);
    recycleTimer = setTimeout(() => {
      if (xhr !== req) return;
      xhr = null;
      req.abort();
      connect();
    }, RECYCLE_MS);
  }

  connect();

  return () => {
    stopped = true;
    clearTimers();
    const req = xhr;
    xhr = null;
    req?.abort();
    onStatus?.(false);
  };
}
