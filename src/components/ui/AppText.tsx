import React from "react";
import { Text, type TextProps, type TextStyle } from "react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { TYPE, type SemanticPalette, type TypeVariant } from "../../theme/tokens";

export type TextTone =
  | "primary"
  | "secondary"
  | "muted"
  | "accent"
  | "success"
  | "warning"
  | "error"
  | "info"
  | "inverse"
  | "onAccent";

export function toneColor(colors: SemanticPalette, tone: TextTone): string {
  switch (tone) {
    case "secondary":
      return colors.foregroundSecondary;
    case "muted":
      return colors.foregroundMuted;
    case "accent":
      return colors.accentPrimary;
    case "success":
      return colors.success;
    case "warning":
      return colors.warning;
    case "error":
      return colors.error;
    case "info":
      return colors.info;
    case "inverse":
      return colors.foregroundInverse;
    case "onAccent":
      return colors.onAccent;
    default:
      return colors.foregroundPrimary;
  }
}

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  tone?: TextTone;
  align?: TextStyle["textAlign"];
  uppercase?: boolean;
}

/** Typography primitive: every screen draws text through the shared type scale. */
export function AppText({
  variant = "body",
  tone = "primary",
  align,
  uppercase,
  style,
  ...rest
}: AppTextProps) {
  const { colors } = useTheme();
  return (
    <Text
      {...rest}
      style={[
        TYPE[variant],
        { color: toneColor(colors, tone) },
        align ? { textAlign: align } : null,
        uppercase || variant === "overline" ? { textTransform: "uppercase" } : null,
        style,
      ]}
    />
  );
}
