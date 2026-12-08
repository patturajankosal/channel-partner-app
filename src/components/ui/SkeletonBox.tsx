import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { cardSurface } from "./surface";
import { useTheme } from "../../theme/ThemeProvider";

export function SkeletonBox({
  width = "100%",
  height = 16,
  radius = 10,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.9, duration: 750, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.45, duration: 750, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: colors.surfaceTertiary,
          opacity,
        },
        style,
      ]}
    />
  );
}

export function SkeletonList({ count = 4 }: { count?: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.list}>
      {Array.from({ length: count }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.item,
            cardSurface(colors),
          ]}
        >
          <SkeletonBox width={44} height={44} radius={12} />
          <View style={styles.col}>
            <SkeletonBox width="55%" height={14} radius={6} />
            <SkeletonBox width="85%" height={12} radius={6} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 10,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 16,
    gap: 12,
  },
  col: {
    flex: 1,
    gap: 8,
  },
});
