import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { AlertCircle } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { AppButton } from "./AppButton";
import { AppText } from "./AppText";

/**
 * Empty / error placeholder: small icon, title, one-line explanation and an optional action.
 * Use `tone="error"` with `onAction` as a retry for failed loads.
 */
export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  tone = "neutral",
  compact = false,
  style,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: "neutral" | "error";
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const shownIcon = icon ?? (tone === "error" ? <AlertCircle size={22} color={colors.error} /> : null);
  return (
    <View style={[styles.wrap, compact ? styles.compact : null, style]}>
      {shownIcon ? (
        <View
          style={[
            styles.iconCircle,
            { backgroundColor: tone === "error" ? colors.errorLight : colors.surfaceSecondary },
          ]}
        >
          {shownIcon}
        </View>
      ) : null}
      <AppText variant="heading" align="center">
        {title}
      </AppText>
      <AppText variant="bodySmall" tone="secondary" align="center" style={styles.desc}>
        {description}
      </AppText>
      {actionLabel && onAction ? (
        <AppButton
          title={actionLabel}
          onPress={onAction}
          variant={tone === "error" ? "secondary" : "primary"}
          compact
          style={styles.cta}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 28,
    paddingHorizontal: 20,
    gap: 6,
  },
  compact: {
    paddingVertical: 16,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  desc: {
    maxWidth: 320,
  },
  cta: {
    marginTop: 10,
    alignSelf: "center",
  },
});
