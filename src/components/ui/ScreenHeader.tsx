import React from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";
import { AppText } from "./AppText";

/**
 * Brand header used by every signed-in screen, after M Connect's attendance header
 * (`bg_attendance_header_gradient.xml`: #0B61CA → #02499D, rounded 24dp lower corners,
 * white title, #E2E8F0 context line).
 *
 * - Tab roots (`large`): overline kicker naming the tab, a larger page title, a one-line
 *   context description and optional `children` (summary chips, a next action) inside the
 *   blue area.
 * - Secondary screens: a back button, title and one-line subtitle on a compact band.
 *
 * The header sits above the screen's scroll view (never over it). The blue band runs under
 * the status bar, whose icons are switched to light while signed in (see AppNavigator).
 */
export function ScreenHeader({
  title,
  subtitle,
  kicker,
  onBack,
  rightAction,
  leading,
  children,
  large = false,
  subtitleLines,
  testID,
}: {
  title: string;
  subtitle?: string;
  kicker?: string;
  onBack?: () => void;
  /** Header actions. Use `IconButton variant="onBrand"` / `AppButton variant="onBrand"` here. */
  rightAction?: React.ReactNode;
  /** Element before the title (e.g. the partner's photo on the dashboard). */
  leading?: React.ReactNode;
  /** Extra content inside the blue area, under the title row. */
  children?: React.ReactNode;
  large?: boolean;
  subtitleLines?: number;
  /** @deprecated Kept for call-site compatibility; the brand header has no divider. */
  bordered?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compactPhone = height < 700 || width < 360;

  const radius = large ? 24 : 20;
  const titleSize = large ? (compactPhone ? 21 : 24) : 18;

  return (
    <View testID={testID} style={[styles.shadowWrap, { borderBottomLeftRadius: radius, borderBottomRightRadius: radius }]}>
      <LinearGradient
        colors={[colors.headerGradientStart, colors.headerGradientEnd]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[
          styles.band,
          {
            paddingTop: insets.top + (large ? (compactPhone ? 8 : 12) : 6),
            paddingBottom: large ? (compactPhone ? 14 : 18) : 12,
            borderBottomLeftRadius: radius,
            borderBottomRightRadius: radius,
          },
        ]}
      >
        <View style={styles.row}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={6}
              style={({ pressed }) => [
                styles.backBtn,
                { backgroundColor: pressed ? colors.headerControlPressed : colors.headerControlBg },
              ]}
            >
              <ArrowLeft size={20} color={colors.onHeader} />
            </Pressable>
          ) : null}
          {leading ? <View style={styles.leading}>{leading}</View> : null}
          <View style={styles.titleBlock}>
            {kicker ? (
              <AppText variant="overline" numberOfLines={1} style={[styles.kicker, { color: colors.onHeaderMuted }]}>
                {kicker}
              </AppText>
            ) : null}
            <AppText
              accessibilityRole="header"
              numberOfLines={1}
              style={{
                color: colors.onHeader,
                fontFamily: large ? FONTS.bold : FONTS.semibold,
                fontSize: titleSize,
                lineHeight: Math.round(titleSize * 1.28),
              }}
            >
              {title}
            </AppText>
            {subtitle ? (
              <AppText
                variant={large ? "bodySmall" : "caption"}
                numberOfLines={subtitleLines ?? (large ? 2 : 1)}
                style={{ color: colors.onHeaderMuted }}
              >
                {subtitle}
              </AppText>
            ) : null}
          </View>
          {rightAction ? <View style={styles.rightSlot}>{rightAction}</View> : null}
        </View>
        {children ? <View style={styles.children}>{children}</View> : null}
      </LinearGradient>
    </View>
  );
}

/** Small translucent pill for facts shown inside the brand header (e.g. "5 protected"). */
export function HeaderChip({ label, dotColor }: { label: string; dotColor?: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.chip, { backgroundColor: colors.headerControlBg }]}>
      {dotColor ? <View style={[styles.chipDot, { backgroundColor: dotColor }]} /> : null}
      <AppText variant="label" numberOfLines={1} style={{ color: colors.onHeader }}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  shadowWrap: {
    // Soft lift so the curved edge reads against the page in both themes.
    backgroundColor: "transparent",
    elevation: 4,
    shadowColor: "#02499D",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    zIndex: 2,
  },
  band: {
    paddingHorizontal: 16,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  leading: {
    flexShrink: 0,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  kicker: {
    opacity: 0.95,
  },
  rightSlot: {
    flexShrink: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  children: {
    marginTop: 12,
    gap: 10,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: "100%",
  },
  chipDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
});
