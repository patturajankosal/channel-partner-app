import React, { useEffect, useRef, useState } from "react";
import { Animated, Keyboard, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BadgePercent, LayoutDashboard, LayoutGrid, Radar, Users } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS, FONTS } from "../../theme/tokens";

/** Vertical inset of the selection thumb inside the capsule (M Connect THUMB_INSET_DP 16 → 8 each side). */
const THUMB_INSET_V = 8;
/** Inner horizontal padding of the capsule (M Connect paddingStart/End 8dp). */
const BAR_PADDING_H = 8;
const MAX_BAR_WIDTH = 480;

/** Distance from the bottom of the window to the bottom edge of the capsule. */
function useBarBottomOffset() {
  const insets = useSafeAreaInsets();
  // Sit just above the gesture pill / 3-button bar; keep a small gap on devices with no inset.
  return Math.max(insets.bottom, 8) + DIMENS.navBarGap;
}

/**
 * Bottom padding a tab-root scroll view needs so its last item scrolls fully clear of the
 * floating capsule (bar height + its offset from the bottom + breathing room).
 */
export function useTabBarInset() {
  return DIMENS.navBarHeight + useBarBottomOffset() + 16;
}

function useSideMargin() {
  const { width } = useWindowDimensions();
  if (width >= MAX_BAR_WIDTH + DIMENS.navBarSideMargin * 2) return (width - MAX_BAR_WIDTH) / 2;
  if (width >= 400) return DIMENS.navBarSideMargin;
  if (width >= 360) return 16;
  return 10;
}

/**
 * Floating glass capsule navigation, after M Connect's GlassNavBar (66dp capsule, 32dp side
 * margins, white glass gradient, hairline border, soft elevation, inset green selection thumb
 * that slides between tabs). It floats over content, so tab screens add `useTabBarInset()` to
 * their scroll content's bottom padding.
 */
export function GlassBottomTabBar({
  state,
  descriptors,
  navigation,
  moreBadgeCount = 0,
}: BottomTabBarProps & { moreBadgeCount?: number }) {
  const { colors, isDark } = useTheme();
  const bottom = useBarBottomOffset();
  const side = useSideMargin();
  const [innerWidth, setInnerWidth] = useState(0);
  const count = state.routes.length;
  const tabWidth = innerWidth > 0 ? innerWidth / count : 0;

  // Hide while the soft keyboard is up (e.g. typing in Leads search) so the capsule never
  // floats over the field or results. Android only; iOS keeps tab bars below the keyboard.
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const a = Keyboard.addListener("keyboardDidShow", () => setKeyboardUp(true));
    const b = Keyboard.addListener("keyboardDidHide", () => setKeyboardUp(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);

  const thumbX = useRef(new Animated.Value(0)).current;
  const placed = useRef(false);
  useEffect(() => {
    if (!tabWidth) return;
    const to = state.index * tabWidth;
    if (!placed.current) {
      thumbX.setValue(to);
      placed.current = true;
      return;
    }
    Animated.spring(thumbX, { toValue: to, useNativeDriver: true, speed: 18, bounciness: 6 }).start();
  }, [state.index, tabWidth, thumbX]);

  const iconFor = (name: string, color: string, focused: boolean) => {
    const props = { size: 22, color, strokeWidth: focused ? 2.2 : 1.8 };
    switch (name) {
      case "DashboardTab":
        return <LayoutDashboard {...props} />;
      case "LeadsTab":
        return <Users {...props} />;
      case "TrackerTab":
        return <Radar {...props} />;
      case "CommissionsTab":
        return <BadgePercent {...props} />;
      default:
        return <LayoutGrid {...props} />;
    }
  };

  if (keyboardUp) return null;

  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom, left: side, right: side }]}>
      <View
        style={[
          styles.capsule,
          {
            backgroundColor: colors.navGlassBottom,
            borderColor: colors.navBorder,
            shadowOpacity: isDark ? 0.5 : 0.14,
          },
        ]}
      >
        <LinearGradient
          colors={[colors.navGlassTop, colors.navGlassBottom]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View
          style={styles.row}
          accessibilityRole="tablist"
          onLayout={(e) => setInnerWidth(e.nativeEvent.layout.width)}
        >
          {tabWidth > 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.thumb,
                { width: tabWidth, backgroundColor: colors.navActivePill, transform: [{ translateX: thumbX }] },
              ]}
            />
          ) : null}

          {state.routes.map((route, index) => {
            const { options } = descriptors[route.key];
            const label =
              typeof options.tabBarLabel === "string" ? options.tabBarLabel : options.title ?? route.name;
            const isFocused = state.index === index;
            const tint = isFocused ? colors.navActiveTint : colors.navInactiveTint;
            const badge = route.name === "WorkspaceTab" && moreBadgeCount > 0 ? moreBadgeCount : 0;

            const onPress = () => {
              const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (!isFocused && !event.defaultPrevented) navigation.navigate(route.name);
            };
            const onLongPress = () => navigation.emit({ type: "tabLongPress", target: route.key });

            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                onLongPress={onLongPress}
                accessibilityRole="tab"
                accessibilityState={{ selected: isFocused }}
                accessibilityLabel={badge ? `${label}, ${badge} unread notifications` : label}
                testID={`tab-${route.name}`}
                style={styles.tab}
              >
                <View>
                  {iconFor(route.name, tint, isFocused)}
                  {badge ? (
                    <View style={[styles.badge, { backgroundColor: colors.error, borderColor: colors.navGlassTop }]}>
                      <Text style={[styles.badgeText, { color: colors.onAccent }]}>
                        {badge > 9 ? "9+" : String(badge)}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text
                  style={[styles.label, { color: tint, fontFamily: isFocused ? FONTS.semibold : FONTS.medium }]}
                  numberOfLines={1}
                  maxFontSizeMultiplier={1.2}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
  },
  capsule: {
    height: DIMENS.navBarHeight,
    borderRadius: DIMENS.navBarHeight / 2,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    // Soft lift (M Connect elevation 10dp).
    elevation: 10,
    shadowColor: "#101828",
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 16,
  },
  row: {
    flex: 1,
    flexDirection: "row",
    marginHorizontal: BAR_PADDING_H,
  },
  thumb: {
    position: "absolute",
    left: 0,
    top: THUMB_INSET_V,
    bottom: THUMB_INSET_V,
    borderRadius: (DIMENS.navBarHeight - THUMB_INSET_V * 2) / 2,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
  },
  badge: {
    position: "absolute",
    top: -6,
    right: -10,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontFamily: FONTS.bold,
    fontSize: 9.5,
  },
});
