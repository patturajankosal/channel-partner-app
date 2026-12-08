import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";

export interface FilterChipItem<T extends string = string> {
  value: T;
  label: string;
  count?: number;
}

/** Horizontally scrolling single-select filter chips with optional counts. */
export function FilterChips<T extends string>({
  items,
  selected,
  onSelect,
  style,
}: {
  items: FilterChipItem<T>[];
  selected: T;
  onSelect: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.row, style]}
      accessibilityRole="tablist"
    >
      {items.map((item) => {
        const active = item.value === selected;
        return (
          <Pressable
            key={item.value}
            onPress={() => onSelect(item.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.count !== undefined ? `${item.label}, ${item.count}` : item.label}
            style={({ pressed }) => [
              styles.pill,
              {
                backgroundColor: active
                  ? colors.surfaceInverse
                  : pressed
                    ? colors.surfaceSecondary
                    : colors.surfacePrimary,
                borderColor: active ? colors.surfaceInverse : colors.border,
              },
            ]}
          >
            <Text
              style={[styles.label, { color: active ? colors.foregroundInverse : colors.foregroundSecondary }]}
              numberOfLines={1}
            >
              {item.label}
            </Text>
            {item.count !== undefined ? (
              <View
                style={[
                  styles.count,
                  { backgroundColor: active ? "rgba(127,127,127,0.28)" : colors.surfaceSecondary },
                ]}
              >
                <Text
                  style={[
                    styles.countText,
                    { color: active ? colors.foregroundInverse : colors.foregroundMuted },
                  ]}
                >
                  {item.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Equal-width segmented control for 2-4 mutually exclusive modes (login method, entry mode). */
export function SegmentedTabs<T extends string>({
  items,
  selected,
  onSelect,
  style,
}: {
  items: FilterChipItem<T>[];
  selected: T;
  onSelect: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.segContainer, { backgroundColor: colors.surfaceSecondary }, style]}
    >
      {items.map((item) => {
        const active = item.value === selected;
        return (
          <Pressable
            key={item.value}
            onPress={() => onSelect(item.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[
              styles.segTab,
              active && {
                backgroundColor: colors.surfacePrimary,
                borderColor: colors.border,
                borderWidth: 1,
                shadowColor: "#000",
                shadowOpacity: 0.06,
                shadowRadius: 3,
                shadowOffset: { width: 0, height: 1 },
                elevation: 1,
              },
            ]}
          >
            <Text
              style={[
                styles.segLabel,
                {
                  color: active ? colors.foregroundPrimary : colors.foregroundSecondary,
                  fontFamily: active ? FONTS.semibold : FONTS.medium,
                },
              ]}
              numberOfLines={1}
            >
              {item.label}
              {item.count !== undefined ? ` (${item.count})` : ""}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 2,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
  },
  label: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
  },
  count: {
    minWidth: 20,
    paddingHorizontal: 5,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: {
    fontFamily: FONTS.monoSemibold,
    fontSize: 11,
  },
  segContainer: {
    flexDirection: "row",
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  segTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  segLabel: {
    fontSize: 13.5,
  },
});
