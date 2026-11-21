import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { answerColor, answerTint, brand, colors, fonts, shadow } from "../../theme";

/**
 * Themed replacement for `Alert.alert`: a centred card dialog (success /
 * warning / error / info / confirm) and a small toast. `show()` returns a
 * promise resolving to the pressed button's `value` (null when dismissed), so
 * call sites read top-to-bottom: `if ((await dialog.confirm(...)) === "ok") …`.
 */

export type DialogVariant = "success" | "warning" | "error" | "info" | "confirm";
export type DialogButton = { label: string; value?: string; style?: "primary" | "cancel" | "destructive" };
export type DialogOptions = {
  variant: DialogVariant;
  title: string;
  message?: string;
  buttons?: DialogButton[];
  /** Tapping the scrim / Android back closes it (resolves null). Default true. */
  dismissable?: boolean;
};
export type ToastVariant = "success" | "info" | "warning" | "error";

type Api = {
  show: (o: DialogOptions) => Promise<string | null>;
  alert: (variant: Exclude<DialogVariant, "confirm">, title: string, message?: string) => Promise<void>;
  confirm: (o: { title: string; message?: string; confirmLabel?: string; cancelLabel?: string; destructive?: boolean }) => Promise<boolean>;
  toast: (message: string, variant?: ToastVariant) => void;
};

const DialogContext = createContext<Api | null>(null);

export function useDialog(): Api {
  const api = useContext(DialogContext);
  if (!api) throw new Error("useDialog must be used inside <DialogProvider>");
  return api;
}

const VARIANT: Record<DialogVariant, { icon: keyof typeof Ionicons.glyphMap; color: string; tint: string }> = {
  success: { icon: "checkmark-circle", color: answerColor.conforme, tint: answerTint.conforme },
  warning: { icon: "alert-circle", color: answerColor.atencao, tint: answerTint.atencao },
  error: { icon: "close-circle", color: answerColor.nao_conforme, tint: answerTint.nao_conforme },
  info: { icon: "information-circle", color: brand.charcoal, tint: colors.surfaceAlt },
  confirm: { icon: "help-circle", color: brand.red, tint: colors.primaryMuted },
};

type Pending = DialogOptions & { resolve: (v: string | null) => void };
type ToastState = { id: number; message: string; variant: ToastVariant };

export function DialogProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<Pending[]>([]);
  const [toastState, setToastState] = useState<ToastState | null>(null);
  const current = queue[0];

  const show = useCallback(
    (o: DialogOptions) => new Promise<string | null>((resolve) => setQueue((q) => [...q, { ...o, resolve }])),
    [],
  );

  const close = useCallback((value: string | null) => {
    setQueue((q) => {
      q[0]?.resolve(value);
      return q.slice(1);
    });
  }, []);

  const api = useMemo<Api>(
    () => ({
      show,
      alert: async (variant, title, message) => {
        await show({ variant, title, message, buttons: [{ label: "OK", style: "primary" }] });
      },
      confirm: async ({ title, message, confirmLabel = "Confirmar", cancelLabel = "Cancelar", destructive }) =>
        (await show({
          variant: "confirm",
          title,
          message,
          buttons: [
            { label: cancelLabel, value: "cancel", style: "cancel" },
            { label: confirmLabel, value: "ok", style: destructive ? "destructive" : "primary" },
          ],
        })) === "ok",
      toast: (message, variant = "info") => setToastState({ id: Date.now(), message, variant }),
    }),
    [show],
  );

  const v = current ? VARIANT[current.variant] : null;
  const buttons = current?.buttons?.length ? current.buttons : [{ label: "OK", style: "primary" as const }];
  const dismissable = current?.dismissable ?? true;

  return (
    <DialogContext.Provider value={api}>
      {children}
      <Modal
        visible={!!current}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => {
          if (dismissable) close(null);
        }}
      >
        <Pressable
          style={styles.scrim}
          onPress={() => {
            if (dismissable) close(null);
          }}
        >
          {current && v && (
            <Pressable style={styles.card} onPress={() => {}}>
              <View style={[styles.iconWrap, { backgroundColor: v.tint }]}>
                <Ionicons name={v.icon} size={34} color={v.color} />
              </View>
              <Text style={styles.title}>{current.title}</Text>
              {!!current.message && <Text style={styles.message}>{current.message}</Text>}
              <View style={[styles.buttons, buttons.length > 2 && styles.buttonsStacked]}>
                {buttons.map((b, i) => (
                  <Pressable
                    key={i}
                    onPress={() => close(b.value ?? b.label)}
                    style={({ pressed }) => [
                      styles.button,
                      buttons.length > 2 && styles.buttonFull,
                      b.style === "cancel"
                        ? styles.buttonCancel
                        : { backgroundColor: b.style === "destructive" ? answerColor.nao_conforme : colors.primary },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Text style={[styles.buttonText, b.style === "cancel" && { color: colors.text }]}>{b.label}</Text>
                  </Pressable>
                ))}
              </View>
            </Pressable>
          )}
        </Pressable>
      </Modal>
      {toastState && <Toast key={toastState.id} {...toastState} onDone={() => setToastState(null)} />}
    </DialogContext.Provider>
  );
}

const TOAST_COLOR: Record<ToastVariant, string> = {
  success: answerColor.conforme,
  info: brand.charcoal,
  warning: answerColor.atencao,
  error: answerColor.nao_conforme,
};
const TOAST_ICON: Record<ToastVariant, keyof typeof Ionicons.glyphMap> = {
  success: "checkmark-circle",
  info: "notifications",
  warning: "alert-circle",
  error: "close-circle",
};

function Toast({ message, variant, onDone }: ToastState & { onDone: () => void }) {
  const insets = useSafeAreaInsets();
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.sequence([
      Animated.timing(anim, { toValue: 1, duration: 180, useNativeDriver: true }),
      Animated.delay(3200),
      Animated.timing(anim, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start(() => onDone());
  }, [anim, onDone]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.toast,
        { top: insets.top + 10, opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-16, 0] }) }] },
      ]}
    >
      <Ionicons name={TOAST_ICON[variant]} size={20} color={TOAST_COLOR[variant]} />
      <Text style={styles.toastText}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: "center", justifyContent: "center", padding: 28 },
  card: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: colors.surface,
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    alignItems: "center",
    ...shadow.lift,
  },
  iconWrap: { width: 60, height: 60, borderRadius: 30, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  title: { fontSize: 19, fontFamily: fonts.display, color: colors.text, textAlign: "center" },
  message: { fontSize: 14.5, fontFamily: fonts.body, color: colors.textMuted, textAlign: "center", lineHeight: 21, marginTop: 8 },
  buttons: { flexDirection: "row", gap: 10, marginTop: 22, alignSelf: "stretch" },
  buttonsStacked: { flexDirection: "column" },
  button: { flex: 1, borderRadius: 12, paddingVertical: 14, alignItems: "center", justifyContent: "center" },
  buttonFull: { flex: 0 },
  buttonCancel: { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border },
  buttonText: { color: colors.primaryText, fontSize: 15, fontFamily: fonts.bold },
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.lift,
  },
  toastText: { flex: 1, color: colors.text, fontSize: 14, fontFamily: fonts.semibold },
});
