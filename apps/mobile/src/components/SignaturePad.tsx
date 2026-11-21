import { useMemo, useRef, useState } from "react";
import { Modal, PanResponder, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import type { NewInspectorSignature } from "@inspev/schema";
import { colors, fonts, shadow } from "../theme";

/**
 * Finger-drawn signature in a modal sheet. Strokes become SVG path data
 * ("M x y L x y …") in the pad's own width×height, which the API stores and
 * the laudo PDF renders as vectors next to the signer's name and time.
 */
export function SignaturePad({
  visible,
  signerName,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  signerName: string;
  onCancel: () => void;
  onConfirm: (sig: NewInspectorSignature) => void;
}) {
  const [strokes, setStrokes] = useState<string[]>([]);
  const [active, setActive] = useState("");
  const size = useRef({ width: 0, height: 0 });
  const current = useRef("");

  const round = (n: number) => Math.round(n * 10) / 10;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          const { locationX, locationY } = e.nativeEvent;
          current.current = `M${round(locationX)} ${round(locationY)}`;
          setActive(current.current);
        },
        onPanResponderMove: (e) => {
          const { locationX, locationY } = e.nativeEvent;
          current.current += ` L${round(locationX)} ${round(locationY)}`;
          setActive(current.current);
        },
        onPanResponderRelease: () => {
          // A tap leaves a lone "M x y" — draw it as a dot so it isn't lost.
          const stroke = current.current.includes("L") ? current.current : `${current.current} l0.1 0.1`;
          setStrokes((s) => [...s, stroke]);
          current.current = "";
          setActive("");
        },
      }),
    [],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    size.current = { width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height };
  };

  const empty = strokes.length === 0;
  const clear = () => setStrokes([]);

  return (
    <Modal visible={visible} transparent animationType="slide" statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.scrim}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Assinatura do inspetor</Text>
              <Text style={styles.subtitle}>Assine com o dedo no quadro abaixo.</Text>
            </View>
            <Pressable onPress={onCancel} hitSlop={12}>
              <Ionicons name="close" size={24} color={colors.textMuted} />
            </Pressable>
          </View>

          <View style={styles.pad} onLayout={onLayout} {...pan.panHandlers}>
            <Svg width="100%" height="100%">
              {[...strokes, active].filter(Boolean).map((d, i) => (
                <Path key={i} d={d} stroke={colors.text} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
              ))}
            </Svg>
            {empty && !active && (
              <View pointerEvents="none" style={styles.placeholder}>
                <Ionicons name="create-outline" size={22} color={colors.textFaint} />
                <Text style={styles.placeholderText}>Assine aqui</Text>
              </View>
            )}
            <View pointerEvents="none" style={styles.baseline} />
          </View>
          <Text style={styles.signer}>{signerName}</Text>
          <Text style={styles.legal}>
            Ao confirmar, você assina eletronicamente esta inspeção (assinatura eletrônica simples, Lei 14.063/2020).
          </Text>

          <View style={styles.buttons}>
            <Pressable onPress={clear} disabled={empty} style={[styles.button, styles.buttonGhost, empty && { opacity: 0.4 }]}>
              <Ionicons name="refresh" size={18} color={colors.text} />
              <Text style={[styles.buttonText, { color: colors.text }]}>Limpar</Text>
            </Pressable>
            <Pressable
              disabled={empty}
              onPress={() =>
                onConfirm({
                  path: strokes.join(" "),
                  width: Math.round(size.current.width) || 320,
                  height: Math.round(size.current.height) || 180,
                  signedAt: new Date(),
                })
              }
              style={[styles.button, styles.buttonPrimary, empty && { opacity: 0.4 }]}
            >
              <Ionicons name="checkmark" size={18} color={colors.primaryText} />
              <Text style={styles.buttonText}>Confirmar e enviar</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 32,
    gap: 10,
    ...shadow.lift,
  },
  headerRow: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  title: { fontSize: 20, fontFamily: fonts.display, color: colors.text },
  subtitle: { fontSize: 13.5, fontFamily: fonts.body, color: colors.textMuted, marginTop: 2 },
  pad: {
    height: 200,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderStyle: "dashed",
    backgroundColor: colors.bg,
    overflow: "hidden",
    marginTop: 6,
  },
  placeholder: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: 6 },
  placeholderText: { fontSize: 14, fontFamily: fonts.medium, color: colors.textFaint },
  baseline: { position: "absolute", left: 24, right: 24, bottom: 44, height: 1, backgroundColor: colors.borderStrong },
  signer: { fontSize: 15, fontFamily: fonts.bold, color: colors.text, textAlign: "center" },
  legal: { fontSize: 11.5, fontFamily: fonts.body, color: colors.textFaint, textAlign: "center", lineHeight: 16 },
  buttons: { flexDirection: "row", gap: 10, marginTop: 6 },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12, paddingVertical: 15 },
  buttonGhost: { flex: 1, backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  buttonPrimary: { flex: 2, backgroundColor: colors.primary },
  buttonText: { color: colors.primaryText, fontSize: 15, fontFamily: fonts.bold },
});
