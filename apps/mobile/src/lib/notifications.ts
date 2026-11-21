import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import type { OrdemServicoSummary } from "@inspev/schema";
import { kvGet, kvSet } from "./db";
import { getSession } from "./session";
import Constants from "expo-constants";
import { registerPushToken } from "./api";

/**
 * Local notifications for the inspector's worklist (no remote push — that
 * needs FCM credentials): "Nova ordem de serviço" when a refresh brings an OS
 * this device hasn't seen, and reminders 30 min / 5 min before an OS's
 * scheduled time (`agendadaPara`), scheduled as OS-level date triggers so they
 * fire even with the app in the background. Reminders are rebuilt on every
 * worklist refresh, so a reschedule/unassignment never leaves a stale one.
 */

const CHANNEL = "ordens";
const REMINDER_OFFSETS_MIN = [30, 5];

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

let channelReady: Promise<void> | null = null;
function ensureChannel(): Promise<void> {
  channelReady ??=
    Platform.OS === "android"
      ? Notifications.setNotificationChannelAsync(CHANNEL, {
          name: "Ordens de serviço",
          description: "Novas OS atribuídas e lembretes de horário agendado",
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 150, 250],
          lightColor: "#C44A3A",
        }).then(() => undefined)
      : Promise.resolve();
  return channelReady;
}

/** Asks for notification permission once (never nags after a refusal). */
export async function ensureNotificationPermission(): Promise<boolean> {
  await ensureChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  if (await kvGet("notif_asked", false)) return false;
  await kvSet("notif_asked", true);
  return (await Notifications.requestPermissionsAsync()).granted;
}

const pad6 = (n: number) => String(n).padStart(6, "0");
const vehicle = (o: OrdemServicoSummary) => o.veiculoPlaca || o.veiculoChassi || "";

async function canNotify(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

function scopedKey(base: string): string {
  return `${base}:${getSession()?.inspector.id ?? "anon"}`;
}

/**
 * Compares a freshly pulled worklist with the OSes already seen on this device
 * (per paired inspector). Returns the new ones and fires a notification for
 * each. The very first worklist after pairing is only recorded — no burst of
 * notifications for everything that was already assigned.
 */
export async function detectNewOrdens(ordens: OrdemServicoSummary[]): Promise<OrdemServicoSummary[]> {
  const seenKey = scopedKey("seen_os");
  const initialized = await kvGet<boolean>(scopedKey("seen_init"), false);
  const seen = new Set(await kvGet<string[]>(seenKey, []));
  const fresh = ordens.filter((o) => !seen.has(o.id));
  // Keep only ids still relevant plus a bounded tail of history.
  const next = [...new Set([...ordens.map((o) => o.id), ...seen])].slice(0, 500);
  await kvSet(seenKey, next);
  if (!initialized) {
    await kvSet(scopedKey("seen_init"), true);
    return [];
  }
  // With server push active the server already announced these — no duplicate local alert.
  if (fresh.length > 0 && !(await kvGet<boolean>(scopedKey("push_active"), false)) && (await canNotify())) {
    await ensureChannel();
    for (const o of fresh) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: "Nova ordem de serviço",
          body: [`OS Nº ${pad6(o.numero)}`, vehicle(o), o.clienteNome].filter(Boolean).join(" · "),
          data: { ordemServicoId: o.id },
        },
        trigger: Platform.OS === "android" ? { channelId: CHANNEL } : null,
      });
    }
  }
  return fresh;
}

/** Rebuilds the scheduled-time reminders for the current worklist. */
export async function scheduleReminders(ordens: OrdemServicoSummary[]): Promise<void> {
  const key = scopedKey("reminder_ids");
  const previous = await kvGet<string[]>(key, []);
  for (const id of previous) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }
  if (!(await canNotify())) {
    await kvSet(key, []);
    return;
  }
  await ensureChannel();
  const now = Date.now();
  const ids: string[] = [];
  for (const o of ordens) {
    if (!o.agendadaPara) continue;
    const at = new Date(o.agendadaPara).getTime();
    for (const mins of REMINDER_OFFSETS_MIN) {
      const fireAt = at - mins * 60_000;
      if (fireAt <= now + 5_000) continue; // already past — skip
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: mins <= 5 ? "Inspeção em 5 minutos" : `Inspeção em ${mins} minutos`,
          body: [`OS Nº ${pad6(o.numero)} em ${mins} min`, vehicle(o), o.clienteNome].filter(Boolean).join(" · "),
          data: { ordemServicoId: o.id },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(fireAt), channelId: CHANNEL },
      });
      ids.push(id);
    }
  }
  await kvSet(key, ids);
}

/** Runs both on a freshly pulled worklist; returns the newly seen OSes. */
export async function processWorklist(ordens: OrdemServicoSummary[]): Promise<OrdemServicoSummary[]> {
  try {
    const fresh = await detectNewOrdens(ordens);
    await scheduleReminders(ordens);
    return fresh;
  } catch {
    // Notifications are best-effort; never fail a sync because of them.
    return [];
  }
}

/** On sign-out: drop pending reminders for this inspector. */
export async function clearReminders(): Promise<void> {
  try {
    const key = scopedKey("reminder_ids");
    for (const id of await kvGet<string[]>(key, [])) {
      await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    }
    await kvSet(key, []);
  } catch {
    // best-effort
  }
}

/**
 * Registers this device for server push (Expo push service → Firebase Cloud
 * Messaging on Android), so a new assignment reaches the phone even with the
 * app closed. Requires the build to carry `google-services.json` and the FCM
 * key on the Expo project; without them Expo can't mint a token and we quietly
 * stay on local notifications.
 */
export async function registerForPush(): Promise<void> {
  try {
    if (!(await canNotify())) return;
    await ensureChannel();
    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
      Constants.easConfig?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await registerPushToken(token, Platform.OS === "ios" ? "ios" : "android");
    await kvSet(scopedKey("push_active"), true);
  } catch (e) {
    await kvSet(scopedKey("push_active"), false).catch(() => {});
    console.log("[push] not available:", e instanceof Error ? e.message : e);
  }
}
