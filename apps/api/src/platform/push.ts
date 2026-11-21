import { db } from "./db";

/**
 * Push notifications to inspectors' phones through Expo's push service (free;
 * on Android it delivers via Firebase Cloud Messaging using the FCM key
 * uploaded to the Expo project). Fire-and-forget: a push failure never fails
 * the request that triggered it. Tokens Expo reports as dead are pruned.
 */
const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

export async function registerPushToken(inspectorId: string, token: string, platform: string): Promise<void> {
  await db()`
    insert into device_push_tokens (token, inspector_id, platform)
    values (${token}, ${inspectorId}, ${platform})
    on conflict (token) do update set inspector_id = excluded.inspector_id, platform = excluded.platform, updated_at = now()`;
}

export async function deletePushTokensFor(inspectorId: string): Promise<void> {
  await db()`delete from device_push_tokens where inspector_id = ${inspectorId}`;
}

type PushMessage = { title: string; body: string; data?: Record<string, unknown> };

async function send(inspectorId: string, msg: PushMessage): Promise<void> {
  const rows: { token: string }[] = await db()`select token from device_push_tokens where inspector_id = ${inspectorId}`;
  if (rows.length === 0) return;
  const res = await fetch(EXPO_PUSH_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(
      rows.map((r) => ({
        to: r.token,
        title: msg.title,
        body: msg.body,
        data: msg.data ?? {},
        sound: "default",
        priority: "high",
        channelId: "ordens", // must match the app's Android channel (apps/mobile/src/lib/notifications.ts)
      })),
    ),
  });
  const body = (await res.json().catch(() => null)) as { data?: { status: string; details?: { error?: string } }[] } | null;
  const tickets = body?.data ?? [];
  for (const [i, ticket] of tickets.entries()) {
    if (ticket.status === "error") {
      const err = ticket.details?.error;
      console.warn(`[push] ${err ?? "error"} for inspector ${inspectorId}`);
      if (err === "DeviceNotRegistered" && rows[i]) {
        await db()`delete from device_push_tokens where token = ${rows[i]!.token}`;
      }
    }
  }
}

export function pushToInspector(inspectorId: string | null | undefined, msg: PushMessage): void {
  if (!inspectorId) return;
  void send(inspectorId, msg).catch((e) => console.warn("[push] send failed:", e));
}

/** "OS Nº 000007 · TST7D89 · Cliente" */
export function osLabel(o: { numero: number; veiculoPlaca: string | null; veiculoChassi: string | null; clienteNome: string }): string {
  return [`OS Nº ${String(o.numero).padStart(6, "0")}`, o.veiculoPlaca ?? o.veiculoChassi, o.clienteNome].filter(Boolean).join(" · ");
}
