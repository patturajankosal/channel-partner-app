import { StyleSheet, type ViewStyle } from "react-native";
import type { SemanticPalette } from "../../theme/tokens";

/**
 * The one card surface used across the app.
 * Light: white card, a barely-there hairline and a soft lift instead of a hard 1px border.
 * Dark: shadows don't read on near-black, so a hairline border separates the card instead.
 */
export function cardSurface(colors: SemanticPalette): ViewStyle {
  if (colors.mode === "dark") {
    return {
      backgroundColor: colors.surfacePrimary,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    };
  }
  return {
    backgroundColor: colors.surfacePrimary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(16, 24, 40, 0.07)",
    elevation: 1,
    shadowColor: "#101828",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  };
}
