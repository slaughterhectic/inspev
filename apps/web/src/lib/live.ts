import { useEffect, useRef, useState } from "react";
import { API_URL, getSessionToken } from "@/lib/api";

/**
 * Live data: one shared EventSource on the API's `/events` SSE stream; every
 * subscribed page refetches when a write lands server-side (an inspector
 * submits, an OS changes status…). If the stream is down, subscribers fall back
 * to a slow poll so the screen never goes stale.
 */

type Sub = { resources?: string[]; fn: () => void };
const subs = new Set<Sub>();
const statusSubs = new Set<(connected: boolean) => void>();
let source: EventSource | null = null;
let connected = false;
let retry: ReturnType<typeof setTimeout> | null = null;

function setConnected(v: boolean) {
  connected = v;
  for (const s of statusSubs) s(v);
}

function open() {
  const token = getSessionToken();
  if (source || !token) return;
  source = new EventSource(`${API_URL}/events?token=${encodeURIComponent(token)}`);
  source.addEventListener("ready", () => setConnected(true));
  source.addEventListener("change", (e) => {
    let resources: string[] = [];
    try {
      resources = (JSON.parse((e as MessageEvent).data) as { resources: string[] }).resources;
    } catch {
      // malformed — refetch everything
    }
    for (const s of subs) {
      if (!s.resources || resources.length === 0 || s.resources.some((r) => resources.includes(r))) s.fn();
    }
  });
  source.onerror = () => {
    setConnected(false);
    source?.close();
    source = null;
    if (subs.size > 0 && !retry) {
      retry = setTimeout(() => {
        retry = null;
        open();
      }, 5000);
    }
  };
}

function close() {
  source?.close();
  source = null;
  if (retry) clearTimeout(retry);
  retry = null;
  setConnected(false);
}

/**
 * Calls `onChange` (debounced) whenever the server reports a change to one of
 * `resources` (all, if omitted). Returns whether the live stream is connected.
 */
export function useLiveUpdates(onChange: () => void, resources?: string[]): boolean {
  const [isLive, setIsLive] = useState(connected);
  const fnRef = useRef(onChange);
  fnRef.current = onChange;
  const key = resources?.join(",") ?? "*";

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const sub: Sub = {
      resources: key === "*" ? undefined : key.split(","),
      fn: () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => fnRef.current(), 250);
      },
    };
    subs.add(sub);
    statusSubs.add(setIsLive);
    open();
    // Fallback poll while the stream is down.
    const poll = setInterval(() => {
      if (!connected) fnRef.current();
    }, 15_000);
    return () => {
      subs.delete(sub);
      statusSubs.delete(setIsLive);
      clearInterval(poll);
      if (timer) clearTimeout(timer);
      if (subs.size === 0) close();
    };
  }, [key]);

  return isLive;
}
