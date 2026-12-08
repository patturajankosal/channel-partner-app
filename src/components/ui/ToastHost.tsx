import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AlertCircle, CheckCircle2, Info, TriangleAlert, WifiOff } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";

export type ToastKind = "success" | "error" | "warning" | "info" | "offline";

interface ToastItem {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
}

interface ToastContextValue {
  showToast: (kind: ToastKind, title: string, description?: string) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  showToast: () => {},
  success: () => {},
  error: () => {},
  info: () => {},
  warning: () => {},
});

/**
 * M Connect Floater-inspired top capsule notification stack.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const idCounter = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (kind: ToastKind, title: string, description?: string) => {
      const id = idCounter.current++;
      setToasts((prev) => [...prev.slice(-2), { id, kind, title, description }]);
      setTimeout(() => dismiss(id), kind === "error" ? 4200 : 3000);
    },
    [dismiss],
  );

  const value: ToastContextValue = {
    showToast,
    success: (t, d) => showToast("success", t, d),
    error: (t, d) => showToast("error", t, d),
    info: (t, d) => showToast("info", t, d),
    warning: (t, d) => showToast("warning", t, d),
  };

  const paletteFor = (kind: ToastKind) => {
    switch (kind) {
      case "success":
        return { bg: colors.successLight, border: colors.success, fg: colors.success, Icon: CheckCircle2 };
      case "error":
        return { bg: colors.errorLight, border: colors.error, fg: colors.error, Icon: AlertCircle };
      case "warning":
        return { bg: colors.warningLight, border: colors.warning, fg: colors.warning, Icon: TriangleAlert };
      case "offline":
        return { bg: colors.surfaceTertiary, border: colors.border, fg: colors.foregroundSecondary, Icon: WifiOff };
      default:
        return { bg: colors.infoLight, border: colors.info, fg: colors.info, Icon: Info };
    }
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <View
        pointerEvents="box-none"
        style={[styles.overlay, { top: insets.top + 10 }]}
      >
        {toasts.map((toast) => {
          const tone = paletteFor(toast.kind);
          const Icon = tone.Icon;
          return (
            <Animated.View key={toast.id} style={styles.toastWrap}>
              <Pressable
                onPress={() => dismiss(toast.id)}
                accessibilityRole="alert"
                style={[
                  styles.capsule,
                  {
                    backgroundColor: isDark ? colors.surfaceSecondary : tone.bg,
                    borderColor: tone.border,
                  },
                ]}
              >
                <Icon size={18} color={tone.fg} />
                <View style={styles.textCol}>
                  <Text
                    style={[styles.title, { color: colors.foregroundPrimary }]}
                    numberOfLines={2}
                  >
                    {toast.title}
                  </Text>
                  {toast.description ? (
                    <Text
                      style={[styles.desc, { color: colors.foregroundSecondary }]}
                      numberOfLines={2}
                    >
                      {toast.description}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 16,
    right: 16,
    zIndex: 9999,
    gap: 8,
  },
  toastWrap: {
    alignItems: "center",
  },
  capsule: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.14,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
    width: "100%",
    maxWidth: 460,
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
    lineHeight: 18,
  },
  desc: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
});
