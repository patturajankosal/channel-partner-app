import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS, FONTS } from "../../theme/tokens";

export type ButtonVariant =
  | "primary"
  /** Alias of primary, kept so every forward action shares one colour. */
  | "accent"
  | "secondary"
  | "tonal"
  | "success"
  | "danger"
  | "dangerOutline"
  | "ghost"
  /** White button for use on the blue brand header. */
  | "onBrand";

export interface AppButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  /** 44dp height instead of 52dp. Still meets the minimum touch target. */
  compact?: boolean;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * M Connect Widget.Mconnect.Button equivalent: 52dp height (44dp compact), 12dp radius,
 * Inter SemiBold label, inline spinner while busy, disabled while loading (prevents double submit).
 */
export function AppButton({
  title,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  compact = false,
  icon,
  iconRight,
  style,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: AppButtonProps) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;

  const palette = (pressed: boolean) => {
    switch (variant) {
      case "primary":
      case "accent":
        return {
          bg: pressed ? colors.buttonPrimaryPressed : colors.buttonPrimary,
          border: "transparent",
          text: colors.onAccent,
        };
      case "tonal":
        return { bg: colors.accentLight, border: "transparent", text: colors.accentPrimary };
      case "success":
        return { bg: colors.success, border: "transparent", text: colors.onAccent };
      case "danger":
        return { bg: colors.error, border: "transparent", text: colors.onAccent };
      case "dangerOutline":
        return { bg: pressed ? colors.errorLight : "transparent", border: colors.error, text: colors.error };
      case "secondary":
        return {
          bg: pressed ? colors.surfaceSecondary : colors.surfacePrimary,
          border: colors.borderStrong,
          text: colors.foregroundPrimary,
        };
      case "ghost":
        return { bg: pressed ? colors.surfaceSecondary : "transparent", border: "transparent", text: colors.accentPrimary };
      case "onBrand":
        return { bg: pressed ? "#DCE9FB" : "#FFFFFF", border: "transparent", text: "#0B61CA" };
    }
  };

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed }) => {
        const p = palette(pressed && !isDisabled);
        return [
          styles.base,
          {
            minHeight: compact ? DIMENS.buttonSmallHeight : DIMENS.buttonHeight,
            paddingHorizontal: compact ? 14 : 18,
            backgroundColor: p.bg,
            borderColor: p.border,
            borderWidth: p.border === "transparent" ? 0 : 1,
            opacity: isDisabled ? 0.5 : 1,
          },
          style,
        ];
      }}
    >
      {({ pressed }) => {
        const p = palette(pressed && !isDisabled);
        return (
          <>
            {loading ? (
              <ActivityIndicator size="small" color={p.text} />
            ) : icon ? (
              <View style={styles.iconSlot}>{icon}</View>
            ) : null}
            <Text
              style={[styles.label, { color: p.text, fontSize: compact ? 14 : 15 }]}
              numberOfLines={1}
            >
              {title}
            </Text>
            {iconRight && !loading ? <View style={styles.iconSlot}>{iconRight}</View> : null}
          </>
        );
      }}
    </Pressable>
  );
}

/** Square icon-only button with a 44dp touch target and optional count badge. */
export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  variant = "outline",
  badge,
  disabled,
  size = 44,
  style,
  testID,
}: {
  icon: React.ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  /** `onBrand`: translucent white control for the blue brand header. */
  variant?: "outline" | "tonal" | "plain" | "primary" | "onBrand";
  badge?: number;
  disabled?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  const onBrand = variant === "onBrand";
  const bg =
    variant === "primary"
      ? colors.buttonPrimary
      : onBrand
        ? colors.headerControlBg
        : variant === "tonal"
        ? colors.accentLight
        : variant === "outline"
          ? colors.surfacePrimary
          : "transparent";
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${accessibilityLabel}, ${badge} unread` : accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled) }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconBtn,
        {
          width: size,
          height: size,
          borderRadius: onBrand ? size / 2 : size >= 44 ? 12 : 10,
          backgroundColor: onBrand
            ? pressed
              ? colors.headerControlPressed
              : bg
            : pressed && variant !== "primary"
              ? colors.surfaceSecondary
              : bg,
          borderColor: colors.border,
          borderWidth: variant === "outline" ? 1 : 0,
          opacity: disabled ? 0.45 : pressed && variant === "primary" ? 0.85 : 1,
        },
        style,
      ]}
    >
      {icon}
      {badge && badge > 0 ? (
        <View
          style={[
            styles.badge,
            { backgroundColor: colors.error, borderColor: onBrand ? colors.headerGradientStart : colors.surfacePrimary },
          ]}
        >
          <Text style={[styles.badgeText, { color: colors.onAccent }]}>{badge > 99 ? "99+" : String(badge)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: DIMENS.buttonCorner,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  iconSlot: {
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    fontFamily: FONTS.semibold,
    letterSpacing: 0,
  },
  iconBtn: {
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
  },
  badgeText: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    lineHeight: 12,
  },
});
