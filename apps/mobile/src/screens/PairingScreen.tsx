import { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { EnrollmentQr } from "@inspev/schema";
import { enroll } from "../lib/api";
import { setSession } from "../lib/session";
import { answerColor, answerTint, colors, fonts, shadow } from "../theme";

/**
 * The locked entry point: the app can do nothing until a device is paired by
 * scanning the QR Code generated in the web panel. A valid scan redeems the
 * single-use code for a long-lived token, which is then stored. Distinct from
 * `ScanOsScreen`'s QR scan (work-order claim), which only runs once paired.
 */
export function PairingScreen({
  onPaired,
  notice,
}: {
  onPaired: () => void;
  notice?: string | null;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [active, setActive] = useState(true);
  const [pairing, setPairing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleScan(raw: string) {
    setActive(false); // stop the continuous scanner while we handle this code

    let qr: EnrollmentQr;
    try {
      qr = EnrollmentQr.parse(JSON.parse(raw));
    } catch {
      setError("QR Code inválido. Use o código gerado no painel.");
      return;
    }

    setError(null);
    setPairing(true);
    try {
      const session = await enroll(qr);
      await setSession({
        apiUrl: qr.url,
        token: session.token,
        inspector: session.inspector,
        expiresAt: session.expiresAt.toISOString(),
      });
      onPaired();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha no pareamento.");
      setPairing(false);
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
        <Image source={require("../../assets/logo.jpg")} style={styles.logo} resizeMode="contain" />
        <Text style={styles.title}>Acesso do inspetor</Text>
        <Text style={styles.subtitle}>
          Aponte a câmera para o QR Code de acesso gerado no painel.
        </Text>
      </View>

      {notice && (
        <View style={styles.notice}>
          <Ionicons name="alert-circle" size={18} color={answerColor.atencao} />
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      )}

      <View style={styles.frame}>
        <View style={styles.frameClip}>
          {permission?.granted ? (
            <>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={active && !pairing ? ({ data }) => void handleScan(data) : undefined}
              />
              {pairing && (
                <View style={styles.overlay}>
                  <ActivityIndicator size="large" color={colors.primary} />
                  <Text style={styles.overlayText}>Pareando…</Text>
                </View>
              )}
              {error && !pairing && (
                // Scanning stopped after a bad read — cover the live feed so it clearly
                // reads as paused until the operator taps "Tentar novamente".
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
          <Text style={styles.muted}>O acesso é liberado pelo gestor e pode ser revogado a qualquer momento.</Text>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: 24 },
  header: { paddingTop: 24, gap: 8 },
  logo: { width: 190, height: 52, marginBottom: 12 },
  notice: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginTop: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: answerTint.atencao,
    borderWidth: 1,
    borderColor: answerColor.atencao,
  },
  noticeText: { flex: 1, color: colors.text, fontSize: 13, fontFamily: fonts.medium, lineHeight: 19 },
  title: { fontSize: 26, fontFamily: fonts.display, color: colors.text },
  subtitle: { fontSize: 15, fontFamily: fonts.body, color: colors.textMuted, lineHeight: 21 },
  frame: {
    alignSelf: "center",
    width: "100%",
    aspectRatio: 1,
    maxWidth: 320,
    marginTop: 32,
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
  footer: { flex: 1, justifyContent: "center", alignItems: "center", gap: 14 },
  error: { color: answerColor.nao_conforme, fontSize: 14, fontFamily: fonts.medium, textAlign: "center" },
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
