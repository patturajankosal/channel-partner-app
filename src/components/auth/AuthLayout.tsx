import React, { useEffect, useState } from "react";
import { Image, Keyboard, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft } from "lucide-react-native";
import { ENV } from "../../config/env";
import { useTheme } from "../../theme/ThemeProvider";
import { AppText } from "../ui/AppText";
import { KeyboardScreen } from "../ui/KeyboardScreen";
import { StatusChip } from "../ui/StatusChip";

const BRAND_MARK = require("../../../assets/brand-mark.png");
/** Pixel aspect of assets/brand-mark.png (trimmed M Connect mark, 600x216). */
const BRAND_ASPECT = 216 / 600;

function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const a = Keyboard.addListener(showEvt, () => setVisible(true));
    const b = Keyboard.addListener(hideEvt, () => setVisible(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return visible;
}

/**
 * Shared frame for the signed-out screens (Login, OTP, Register, Activate, Application status).
 *
 * The upper part of the screen carries the Manju brand mark with room to breathe; the title,
 * form and actions sit lower, closer to the thumb. The brand zone is a flexible spacer inside a
 * `flexGrow` scroll body: on tall screens it expands, on short screens or with the keyboard open
 * it collapses to a compact strip, so every field and button stays visible and scrollable.
 */
export function AuthLayout({
  title,
  subtitle,
  onBack,
  backLabel = "Back",
  children,
  footer,
  testID,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  backLabel?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyboardVisible = useKeyboardVisible();

  const shortScreen = height < 700;
  const compact = keyboardVisible || shortScreen;
  const markWidth = keyboardVisible ? 96 : shortScreen ? 120 : 156;
  const brandMinHeight = keyboardVisible ? 64 : shortScreen ? 112 : 168;

  return (
    <KeyboardScreen
      testID={testID}
      // Opaque status-bar spacer so scrolled content never runs under the clock/icons (edge-to-edge).
      header={<View style={{ height: insets.top, backgroundColor: colors.windowBg }} />}
      contentStyle={[styles.content, { paddingTop: 8 }]}
    >
      <View style={styles.topRow}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={backLabel}
            hitSlop={4}
            style={({ pressed }) => [
              styles.back,
              { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceSecondary : colors.surfacePrimary },
            ]}
          >
            <ArrowLeft size={20} color={colors.foregroundPrimary} />
          </Pressable>
        ) : (
          <View style={styles.backPlaceholder} />
        )}
        {ENV.buildLabel ? <StatusChip label={ENV.buildLabel} tone="amber" /> : null}
      </View>

      <View
        style={[styles.brandZone, { minHeight: brandMinHeight, gap: compact ? 6 : 10 }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel="Manju Groups Channel Partner"
      >
        <Image
          source={BRAND_MARK}
          style={{ width: markWidth, height: Math.round(markWidth * BRAND_ASPECT) }}
          resizeMode="contain"
          fadeDuration={0}
        />
        <AppText variant="overline" tone="secondary" style={styles.brandLabel}>
          Manju Groups · Channel Partner
        </AppText>
      </View>

      <View style={styles.formBlock}>
        <View style={styles.titleBlock}>
          <AppText variant="display" accessibilityRole="header">
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="body" tone="secondary">
              {subtitle}
            </AppText>
          ) : null}
        </View>

        {children}

        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </View>
    </KeyboardScreen>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    gap: 0,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 44,
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backPlaceholder: {
    width: 44,
    height: 44,
  },
  brandZone: {
    // Flexible spacer: grows on tall screens, collapses to minHeight on short ones / with the IME.
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
  },
  brandLabel: {
    textAlign: "center",
  },
  formBlock: {
    gap: 20,
    paddingTop: 8,
  },
  titleBlock: {
    gap: 6,
  },
  footer: {
    gap: 10,
    marginTop: 4,
  },
});
