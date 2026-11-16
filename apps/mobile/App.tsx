import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFonts, Sora_600SemiBold, Sora_700Bold } from "@expo-google-fonts/sora";
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
} from "@expo-google-fonts/manrope";
import { OrdensScreen } from "./src/screens/OrdensScreen";
import { InspectionsScreen } from "./src/screens/InspectionsScreen";
import { FillChecklistScreen } from "./src/screens/FillChecklistScreen";
import { PairingScreen } from "./src/screens/PairingScreen";
import { listDrafts } from "./src/lib/offline";
import { useSync } from "./src/lib/useSync";
import { useSession } from "./src/lib/useSession";
import type { AuthFailure } from "./src/lib/api";
import type { Session } from "./src/lib/session";
import { colors, fonts } from "./src/theme";

type Route = { name: "tabs" } | { name: "fill"; ordemServicoId: string; draftId?: string };
type Tab = "ordens" | "inspections";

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
    void signOut();
  }, [signOut]);

  if ((!fontsLoaded && !fontError) || !ready) {
    return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
  }

  return (
    <SafeAreaProvider>
      {session ? (
        <MainApp session={session} onSignOut={onSignOut} onRevoked={onRevoked} />
      ) : (
        <PairingScreen notice={notice} onPaired={onPaired} />
      )}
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
  const [route, setRoute] = useState<Route>({ name: "tabs" });
  const [tab, setTab] = useState<Tab>("ordens");
  const sync = useSync(onRevoked);

  // On launch, offer to resume an in-progress fill: one draft prompts to resume;
  // several send the operator to the Inspeções tab (its "Em andamento" section).
  const promptedDrafts = useRef(false);
  useEffect(() => {
    if (promptedDrafts.current) return;
    promptedDrafts.current = true;
    (async () => {
      const drafts = await listDrafts();
      if (drafts.length === 0) return;
      if (drafts.length > 1) {
        setTab("inspections");
        return;
      }
      const { draft } = drafts[0]!;
      Alert.alert(
        "Retomar preenchimento?",
        `Há uma inspeção em andamento${draft.vehiclePlate ? ` (${draft.vehiclePlate})` : ""}. Deseja continuar de onde parou?`,
        [
          { text: "Agora não", style: "cancel" },
          {
            text: "Retomar",
            onPress: () => setRoute({ name: "fill", ordemServicoId: draft.ordemServicoId, draftId: draft.id }),
          },
        ],
      );
    })();
  }, []);

  if (route.name === "fill") {
    return (
      <FillChecklistScreen
        ordemServicoId={route.ordemServicoId}
        resumeDraftId={route.draftId}
        onUnauthorized={onRevoked}
        onClose={() => {
          setRoute({ name: "tabs" });
          void sync.refresh();
        }}
      />
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.body}>
        {tab === "ordens" ? (
          <OrdensScreen
            sync={sync}
            inspector={session.inspector}
            onSignOut={onSignOut}
            onPick={(ordemServicoId) => setRoute({ name: "fill", ordemServicoId })}
          />
        ) : (
          <InspectionsScreen
            sync={sync}
            onResume={(ordemServicoId, draftId) => setRoute({ name: "fill", ordemServicoId, draftId })}
          />
        )}
      </View>
      <TabBar tab={tab} pending={sync.pending} onChange={setTab} />
    </View>
  );
}

function TabBar({
  tab,
  pending,
  onChange,
}: {
  tab: Tab;
  pending: number;
  onChange: (t: Tab) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
      <TabItem
        label="Minhas OS"
        icon="clipboard"
        active={tab === "ordens"}
        onPress={() => onChange("ordens")}
      />
      <TabItem
        label="Inspeções"
        icon="document-text"
        active={tab === "inspections"}
        badge={pending}
        onPress={() => onChange("inspections")}
      />
    </View>
  );
}

function TabItem({
  label,
  icon,
  active,
  badge = 0,
  onPress,
}: {
  label: string;
  icon: "clipboard" | "document-text";
  active: boolean;
  badge?: number;
  onPress: () => void;
}) {
  const color = active ? colors.primary : colors.textMuted;
  return (
    <Pressable style={styles.tabItem} onPress={onPress} hitSlop={6}>
      <View>
        <Ionicons name={active ? icon : (`${icon}-outline` as const)} size={22} color={color} />
        {badge > 0 && (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 9 ? "9+" : badge}</Text>
          </View>
        )}
      </View>
      <Text style={[styles.tabLabel, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
  tabBar: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bg,
    paddingTop: 8,
  },
  tabItem: { flex: 1, alignItems: "center", gap: 3, paddingVertical: 2 },
  tabLabel: { fontSize: 11, fontFamily: fonts.semibold },
  badge: {
    position: "absolute",
    top: -5,
    right: -10,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: colors.primaryText, fontSize: 10, fontFamily: fonts.bold },
});
