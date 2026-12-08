import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Image, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, ArrowRight, BadgeCheck, BadgePercent, Route, ShieldCheck } from "lucide-react-native";
import { AppButton } from "../../components/ui/AppButton";
import { AppText } from "../../components/ui/AppText";
import { useTheme } from "../../theme/ThemeProvider";

const BRAND_MARK = require("../../../assets/brand-mark.png");
const BRAND_ASPECT = 216 / 600;

type Slide = {
  key: string;
  icon: (color: string) => React.ReactNode;
  title: string;
  body: string;
  points: string[];
};

const SLIDES: Slide[] = [
  {
    key: "verify",
    icon: (c) => <BadgeCheck size={44} color={c} strokeWidth={1.8} />,
    title: "Become a verified partner",
    body: "Register your firm, activate your account with a mobile OTP, and upload your KYC documents.",
    points: ["Your CPM reviews and approves your account", "Check your application status any time"],
  },
  {
    key: "protect",
    icon: (c) => <ShieldCheck size={44} color={c} strokeWidth={1.8} />,
    title: "Add and protect buyer leads",
    body: "Register a buyer before their site visit. Manju Groups protects the lead under your account.",
    points: ["Duplicate checks run on the server", "A site visit extends the protection"],
  },
  {
    key: "track",
    icon: (c) => <Route size={44} color={c} strokeWidth={1.8} />,
    title: "Track every lead's journey",
    body: "Follow each buyer from registration to site visit and booking, with the days of protection left.",
    points: ["See which leads are about to expire", "Get alerts for visits, expiry and payouts"],
  },
  {
    key: "rates",
    icon: (c) => <BadgePercent size={44} color={c} strokeWidth={1.8} />,
    title: "Rates, profile and documents",
    body: "View live commission rates for each project, and keep your profile and documents complete.",
    points: ["Estimate your payout per project", "Bank details and KYC kept in one place"],
  },
];

/**
 * First-launch introduction, shown once per installation before Login/Register.
 * Mandatory (no skip), four short steps, Back/Next and Get started. It asks for no
 * permissions; completion is stored locally by the caller.
 */
export function IntroScreen({ onDone }: { onDone: () => void }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const short = height < 700;
  const [index, setIndex] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  const slide = SLIDES[index];
  const last = index === SLIDES.length - 1;

  useEffect(() => {
    fade.setValue(0);
    Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    AccessibilityInfo.announceForAccessibility(`Step ${index + 1} of ${SLIDES.length}. ${slide.title}`);
  }, [index, fade, slide.title]);

  const go = (next: number) => setIndex(Math.max(0, Math.min(SLIDES.length - 1, next)));

  const markWidth = short ? 110 : 132;

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]} testID="intro-screen">
      <StatusBar style="light" />
      <LinearGradient
        colors={[colors.headerGradientStart, colors.headerGradientEnd]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.hero, { paddingTop: insets.top + (short ? 12 : 20), paddingBottom: short ? 22 : 32 }]}
      >
        <View style={styles.heroTop}>
          <View style={styles.markPlate}>
            <Image
              source={BRAND_MARK}
              style={{ width: markWidth, height: Math.round(markWidth * BRAND_ASPECT) }}
              resizeMode="contain"
              accessibilityLabel="Manju Groups"
            />
          </View>
          <AppText variant="label" style={styles.stepText}>
            {index + 1} of {SLIDES.length}
          </AppText>
        </View>
        <Animated.View style={[styles.iconWrap, { opacity: fade, marginTop: short ? 14 : 26 }]}>
          <View style={[styles.iconCircle, short && styles.iconCircleSmall]}>{slide.icon("#FFFFFF")}</View>
        </Animated.View>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false} bounces={false}>
        <Animated.View style={{ opacity: fade, gap: 12 }} accessibilityLiveRegion="polite">
          <AppText variant="overline" tone="accent">
            Manju Channel Partner
          </AppText>
          <AppText variant="display" accessibilityRole="header">
            {slide.title}
          </AppText>
          <AppText variant="body" tone="secondary">
            {slide.body}
          </AppText>
          <View style={styles.points}>
            {slide.points.map((p) => (
              <View key={p} style={styles.point}>
                <View style={[styles.pointDot, { backgroundColor: colors.success }]} />
                <AppText variant="bodySmall" style={styles.flex}>
                  {p}
                </AppText>
              </View>
            ))}
          </View>
        </Animated.View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 16, borderTopColor: colors.borderLight }]}>
        <View style={styles.dots} accessible accessibilityLabel={`Step ${index + 1} of ${SLIDES.length}`}>
          {SLIDES.map((s, i) => (
            <View
              key={s.key}
              style={[
                styles.dot,
                i === index
                  ? { width: 22, backgroundColor: colors.buttonPrimary }
                  : { backgroundColor: isDark ? "#3F3F46" : "#D0D5DD" },
              ]}
            />
          ))}
        </View>
        <View style={styles.buttons}>
          {index > 0 ? (
            <Pressable
              onPress={() => go(index - 1)}
              accessibilityRole="button"
              accessibilityLabel="Previous step"
              hitSlop={6}
              style={({ pressed }) => [
                styles.backBtn,
                { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceSecondary : colors.surfacePrimary },
              ]}
              testID="intro-back"
            >
              <ArrowLeft size={20} color={colors.foregroundPrimary} />
            </Pressable>
          ) : null}
          <AppButton
            title={last ? "Get started" : "Next"}
            iconRight={<ArrowRight size={18} color={colors.onAccent} />}
            onPress={() => (last ? onDone() : go(index + 1))}
            style={styles.flex}
            testID={last ? "intro-get-started" : "intro-next"}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  hero: {
    paddingHorizontal: 20,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  markPlate: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  stepText: { color: "#E2E8F0" },
  iconWrap: { alignItems: "center" },
  iconCircle: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: "rgba(255,255,255,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  iconCircleSmall: { width: 88, height: 88, borderRadius: 44 },
  body: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 16,
  },
  points: { gap: 10, marginTop: 4 },
  point: { flexDirection: "row", alignItems: "center", gap: 10 },
  pointDot: { width: 8, height: 8, borderRadius: 4 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    gap: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { height: 8, width: 8, borderRadius: 4 },
  buttons: { flexDirection: "row", gap: 10 },
  backBtn: {
    width: 52,
    height: 52,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
