import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { HTTPException } from "hono/http-exception";
import { getSession } from "./users/users.repo";
import { subscribeChanges, type ChangeEvent } from "../platform/events";

/**
 * Server-Sent Events stream of data changes for the web dashboard. EventSource
 * can't send custom headers, so the session token rides in `?token=`; it's the
 * same opaque token, validated the same way as `requireSession`.
 */
export const eventRoutes = new Hono().get("/", async (c) => {
  const token = c.req.query("token");
  if (!token || !(await getSession(token))) throw new HTTPException(401, { message: "Invalid or expired session" });

  return streamSSE(c, async (stream) => {
    const queue: ChangeEvent[] = [];
    let wake: (() => void) | null = null;
    const unsubscribe = subscribeChanges((e) => {
      queue.push(e);
      wake?.();
    });
    stream.onAbort(() => {
      unsubscribe();
      wake?.();
    });

    await stream.writeSSE({ event: "ready", data: "{}" });
    while (!stream.aborted) {
      // Wake on a change, or every 15s to send a heartbeat (keeps proxies and Bun's idle timer happy).
      await new Promise<void>((resolve) => {
        wake = resolve;
        setTimeout(resolve, 15_000);
      });
      wake = null;
      if (stream.aborted) break;
      if (queue.length === 0) {
        await stream.writeSSE({ event: "ping", data: "{}" });
        continue;
      }
      const batch = queue.splice(0);
      const resources = [...new Set(batch.map((e) => e.resource))];
      await stream.writeSSE({ event: "change", data: JSON.stringify({ resources }) });
    }
    unsubscribe();
  });
});
