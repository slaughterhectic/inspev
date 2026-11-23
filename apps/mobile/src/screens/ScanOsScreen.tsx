import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { WorkOrderQr } from "@inspev/schema";
import { claimOrdem, NetworkError, UnauthorizedError, type AuthFailure } from "../lib/api";
import { cacheOrdem, getCachedOrdem } from "../lib/offline";
import { colors, fonts, shadow } from "../theme";

/**
 * The work-order-QR fast path: scan the QR reception shows/prints for an OS to
 * jump straight into it — claiming it to this device's inspector in one step if
 * nobody else got there first. Distinct from `PairingScreen`'s QR (device
 * enrollment); this only runs once already paired.
 */
export function ScanOsScreen({
  onClose,
  onClaimed,
  onUnauthorized,
}: {
  onClose: () => void;
  onClaimed: (ordemServicoId: string) => void;
  onUnauthorized: (reason: AuthFailure) => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [active, setActive] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleScan(raw: string) {
    setActive(false);

    let qr: WorkOrderQr;
    try {
      qr = WorkOrderQr.parse(JSON.parse(raw));
    } catch {
      setError("QR Code inválido. Use o código exibido na recepção para esta OS.");
      return;
    }

    setError(null);
    // Already on this phone (assigned to this inspector): open it directly —
    // works with no connection. The app checks it isn't already filled.
    if (await getCachedOrdem(qr.ordemServicoId)) {
      onClaimed(qr.ordemServicoId);
      return;
    }
    setClaiming(true);
    try {
      const ordem = await claimOrdem(qr.ordemServicoId);
      await cacheOrdem({
        ...ordem,
        inspetorNome: null,
        checklistNome: null,
      });
      onClaimed(ordem.id);
    } catch (e) {
      if (e instanceof UnauthorizedError) {
        onUnauthorized(e.reason);
        return;
      }
      setError(
        e instanceof NetworkError
          ? "Sem conexão — esta OS ainda não está no aparelho. Tente de novo quando houver sinal."
          : e instanceof Error
            ? e.message
            : "Não foi possível assumir esta OS.",
      );
      setClaiming(false);
    }
  }

  function retry() {
    setError(null);
    setActive(true);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={12}>
          <Text style={styles.link}>‹ Minhas OS</Text>
        </Pressable>
        <Text style={styles.title}>Escanear OS</Text>
        <Text style={styles.subtitle}>Aponte a câmera para o QR Code da ordem de serviço na recepção.</Text>
      </View>

      <View style={styles.frame}>
        <View style={styles.frameClip}>
          {permission?.granted ? (
            <>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={active && !claiming ? ({ data }) => void handleScan(data) : undefined}
              />
              {claiming && (
                <View style={styles.overlay}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text style={styles.overlayText}>Assumindo OS…</Text>
                </View>
              )}
              {error && !claiming && (
                <View style={styles.overlay}>
                  <Ionicons name="scan-outline" size={44} color={colors.textMuted} />
                  <Text style={styles.overlayText}>Leitura pausada</Text>
                </View>
              )}
            </>
          ) : (
            <View style={styles.permission}>
              <Ionicons name="qr-code-outline" size={48} color={colors.textMuted} />
              <Text style={styles.permissionText}>
                {permission && !permission.canAskAgain
                  ? "Permissão de câmera negada. Habilite-a nas configurações do aparelho."
                  : "Precisamos da câmera para ler o QR Code."}
              </Text>
              {permission?.canAskAgain !== false && (
                <Pressable style={styles.button} onPress={requestPermission}>
                  <Text style={styles.buttonText}>Permitir câmera</Text>
                </Pressable>
              )}
            </View>
          )}
        </View>
      </View>

      <View style={styles.footer}>
        {error ? (
          <>
            <Text style={styles.error}>{error}</Text>
            <Pressable style={styles.button} onPress={retry}>
              <Text style={styles.buttonText}>Tentar novamente</Text>
            </Pressable>
          </>
        ) : (
          <Text style={styles.muted}>Uma OS só pode ser assumida enquanto ninguém mais a assumiu.</Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24 },
  header: { paddingTop: 16, gap: 8 },
  link: { color: colors.primary, fontFamily: fonts.semibold, fontSize: 15, marginBottom: 8 },
  title: { fontSize: 24, fontFamily: fonts.display, color: colors.text },
  subtitle: { fontSize: 14, fontFamily: fonts.body, color: colors.textMuted, lineHeight: 20 },
  frame: {
    alignSelf: "center",
    width: "100%",
    aspectRatio: 1,
    maxWidth: 320,
    marginTop: 28,
    borderRadius: 24,
    ...shadow.lift,
  },
  frameClip: {
    flex: 1,
    borderRadius: 24,
    overflow: "hidden",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: "rgba(0, 0, 0, 0.72)",
  },
  overlayText: { color: "#FFFFFF", fontSize: 15, fontFamily: fonts.semibold },
  permission: { flex: 1, alignItems: "center", justifyContent: "center", gap: 14, padding: 24 },
  permissionText: { color: colors.textMuted, fontSize: 14, fontFamily: fonts.body, textAlign: "center", lineHeight: 20 },
  footer: { flex: 1, justifyContent: "center", alignItems: "center", gap: 14, paddingBottom: 24 },
  error: { color: "hsl(4, 72%, 65%)", fontSize: 14, fontFamily: fonts.medium, textAlign: "center" },
  muted: { color: colors.textFaint, fontSize: 13, fontFamily: fonts.body, textAlign: "center", lineHeight: 19 },
  button: {
    backgroundColor: colors.primary,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 12,
    ...shadow.card,
  },
  buttonText: { color: colors.primaryText, fontSize: 15, fontFamily: fonts.bold },
});
