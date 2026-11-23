import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, BackHandler } from "react-native";
import * as Notifications from "expo-notifications";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFonts, Sora_600SemiBold, Sora_700Bold } from "@expo-google-fonts/sora";
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from "@expo-google-fonts/manrope";
import { QueueScreen } from "./src/screens/QueueScreen";
import { ScanOsScreen } from "./src/screens/ScanOsScreen";
import { FillChecklistScreen } from "./src/screens/FillChecklistScreen";
import { PairingScreen } from "./src/screens/PairingScreen";
import { getLocalOrderState, listDrafts } from "./src/lib/offline";
import { useSync } from "./src/lib/useSync";
import { useSession } from "./src/lib/useSession";
import type { AuthFailure } from "./src/lib/api";
import type { Session } from "./src/lib/session";
import { colors, fonts } from "./src/theme";
import { DialogProvider, useDialog } from "./src/components/ui/AppDialog";
import { clearReminders } from "./src/lib/notifications";

// A small hand-rolled route state machine (no navigation library) — this is
// the exact pattern the sibling INSPEC project proved out for a 3-screen flow
// (queue / scan / fill) plus pairing; it's simpler than wiring up
// react-navigation for something this shallow.
type Route = { name: "queue" } | { name: "scan" } | { name: "fill"; ordemServicoId: string; draftId?: string };

/** Explains, on the pairing screen, why the app just locked the inspector out. */
function lockoutNotice(reason: AuthFailure): string {
  const why =
    reason === "revoked"
      ? "Seu acesso foi revogado pelo gestor."
      : reason === "expired"
        ? "Sua sessão expirou por inatividade."
        : "Sua sessão não é mais válida.";
  return `${why} Pareie novamente para continuar — suas inspeções pendentes continuam salvas.`;
}

export default function App() {
  const { ready, session, refresh, signOut } = useSession();
  const [notice, setNotice] = useState<string | null>(null);
  const [fontsLoaded, fontError] = useFonts({
    Sora_600SemiBold,
    Sora_700Bold,
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
  });

  // A rejected token (revoked/expired) drops the app back to pairing and shows why.
  const onRevoked = useCallback(
    (reason: AuthFailure) => {
      setNotice(lockoutNotice(reason));
      void clearReminders();
      void signOut();
    },
    [signOut],
  );
  const onPaired = useCallback(() => {
    setNotice(null);
    refresh();
  }, [refresh]);
  const onSignOut = useCallback(() => {
    setNotice(null);
    void clearReminders();
    void signOut();
  }, [signOut]);

  if ((!fontsLoaded && !fontError) || !ready) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }

  return (
    <SafeAreaProvider>
      <DialogProvider>
        {session ? (
          <MainApp session={session} onSignOut={onSignOut} onRevoked={onRevoked} />
        ) : (
          <PairingScreen notice={notice} onPaired={onPaired} />
        )}
      </DialogProvider>
    </SafeAreaProvider>
  );
}

/** The paired experience: the queue self-syncs and a revoked token locks back out. */
function MainApp({
  session,
  onSignOut,
  onRevoked,
}: {
  session: Session;
  onSignOut: () => void;
  onRevoked: (reason: AuthFailure) => void;
}) {
  const [route, setRoute] = useState<Route>({ name: "queue" });
  const sync = useSync(onRevoked);
  const dialog = useDialog();

  const routeRef = useRef(route);
  routeRef.current = route;

  /**
   * The only way into the fill screen. One inspection per order: if this
   * order's inspection is already waiting to send, show that instead of a new
   * (duplicate) fill; if a draft exists, continue it.
   */
  const openOrder = useCallback(
    async (ordemServicoId: string, draftId?: string) => {
      const local = await getLocalOrderState(ordemServicoId);
      if (local.kind === "queued") {
        setRoute({ name: "queue" });
        await dialog.alert(
          "info",
          "OS já preenchida",
          local.state === "attention"
            ? "Esta OS já foi preenchida e o envio precisa da sua atenção. Veja o cartão no topo de Minhas OS."
            : "Esta OS já foi preenchida e está aguardando envio — ela será enviada automaticamente. Veja o cartão no topo de Minhas OS.",
        );
        return;
      }
      setRoute({ name: "fill", ordemServicoId, draftId: local.kind === "draft" ? local.draftId : draftId });
    },
    [dialog],
  );

  // Android hardware/gesture back for the app-level routes. Child effects run
  // first, so this listener is called *before* the fill screen's own one: hand
  // "fill" back (return false) so FillChecklistScreen handles stage → overview →
  // leave; the scanner returns to the queue; on the queue the system default
  // applies (app goes to the background).
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (routeRef.current.name === "scan") {
        setRoute({ name: "queue" });
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  // Tapping a work-order notification brings the inspector to the queue —
  // unless they're mid-fill, which we never interrupt (the draft is safe anyway).
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener(() => {
      if (routeRef.current.name !== "fill") setRoute({ name: "queue" });
      void sync.runSync();
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // On launch, offer to resume an in-progress fill if there's exactly one —
  // several just stay visible as "continue" rows on their OS cards in the queue.
  const promptedDrafts = useRef(false);
  useEffect(() => {
    if (promptedDrafts.current) return;
    promptedDrafts.current = true;
    (async () => {
      const drafts = await listDrafts();
      if (drafts.length !== 1) return;
      const { draft } = drafts[0]!;
      const resume = await dialog.confirm({
        title: "Retomar preenchimento?",
        message: `Há uma inspeção em andamento${draft.vehiclePlate ? ` (${draft.vehiclePlate})` : ""}. Deseja continuar de onde parou?`,
        confirmLabel: "Retomar",
        cancelLabel: "Agora não",
      });
      if (resume) void openOrder(draft.ordemServicoId, draft.id);
    })();
  }, []);

  if (route.name === "fill") {
    return (
      <FillChecklistScreen
        ordemServicoId={route.ordemServicoId}
        resumeDraftId={route.draftId}
        onUnauthorized={onRevoked}
        onClose={() => {
          setRoute({ name: "queue" });
          void sync.refresh();
        }}
      />
    );
  }

  if (route.name === "scan") {
    return (
      <ScanOsScreen
        onClose={() => setRoute({ name: "queue" })}
        onUnauthorized={onRevoked}
        onClaimed={(ordemServicoId) => void openOrder(ordemServicoId)}
      />
    );
  }

  return (
    <View style={styles.root}>
      <QueueScreen
        sync={sync}
        inspector={session.inspector}
        onSignOut={onSignOut}
        onScan={() => setRoute({ name: "scan" })}
        onPick={(ordemServicoId, draftId) => void openOrder(ordemServicoId, draftId)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
});
