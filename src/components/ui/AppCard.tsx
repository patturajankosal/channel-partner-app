import React from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { ChevronRight } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { DIMENS } from "../../theme/tokens";
import { AppText } from "./AppText";
import { cardSurface } from "./surface";

export interface AppCardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** "outlined" (default) = the shared card surface (soft lift in light, hairline in dark); "tonal" = secondary surface, flat. */
  variant?: "outlined" | "tonal";
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

export function AppCard({
  children,
  style,
  variant = "outlined",
  onPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: AppCardProps) {
  const { colors } = useTheme();
  const base: ViewStyle =
    variant === "tonal" ? { backgroundColor: colors.surfaceSecondary, borderWidth: 0 } : cardSurface(colors);

  if (onPress) {
    return (
      <Pressable
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        style={({ pressed }) => [
          styles.card,
          base,
          pressed ? { backgroundColor: colors.surfaceSecondary } : null,
          style,
        ]}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <View testID={testID} style={[styles.card, base, style]}>
      {children}
    </View>
  );
}

/** Small uppercase section label with an optional trailing action link. */
export function SectionHeader({
  title,
  actionLabel,
  onAction,
  count,
  style,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  count?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.sectionHeader, style]}>
      <AppText variant="overline" tone="muted" accessibilityRole="header" style={styles.sectionTitle}>
        {title}
        {count !== undefined ? `  ·  ${count}` : ""}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={10}
          style={styles.sectionAction}
        >
          <AppText variant="label" tone="accent">
            {actionLabel}
          </AppText>
          <ChevronRight size={14} color={colors.accentPrimary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * Card with a header row (title, optional description, trailing action) and padded body.
 * Pass `flush` when the body renders its own full-bleed rows (lists).
 */
export function SectionCard({
  title,
  description,
  action,
  children,
  contentStyle,
  style,
  flush = false,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  flush?: boolean;
}) {
  return (
    <AppCard style={[styles.sectionCard, style]}>
      <View style={[styles.header, flush ? { paddingBottom: 10 } : null]}>
        <View style={styles.headerText}>
          <AppText variant="heading" accessibilityRole="header" numberOfLines={2}>
            {title}
          </AppText>
          {description ? (
            <AppText variant="caption" tone="secondary" style={styles.desc}>
              {description}
            </AppText>
          ) : null}
        </View>
        {action ? <View style={styles.action}>{action}</View> : null}
      </View>
      <View style={[flush ? null : styles.body, contentStyle]}>{children}</View>
    </AppCard>
  );
}

/** Tappable row used for navigation lists (More hub, settings). */
export function ListRow({
  icon,
  title,
  subtitle,
  trailing,
  onPress,
  showChevron = true,
  divider = false,
  destructive = false,
  accessibilityLabel,
}: {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  trailing?: React.ReactNode;
  onPress?: () => void;
  showChevron?: boolean;
  divider?: boolean;
  destructive?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={accessibilityLabel ?? (subtitle ? `${title}. ${subtitle}` : title)}
      style={({ pressed }) => [
        styles.listRow,
        divider ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderLight } : null,
        pressed ? { backgroundColor: colors.surfaceSecondary } : null,
      ]}
    >
      {icon ? (
        <View style={[styles.listIcon, { backgroundColor: destructive ? colors.errorLight : colors.surfaceSecondary }]}>
          {icon}
        </View>
      ) : null}
      <View style={styles.listText}>
        <AppText variant="subheading" tone={destructive ? "error" : "primary"} numberOfLines={1}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" tone="secondary" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {trailing}
      {onPress && showChevron ? <ChevronRight size={18} color={colors.foregroundMuted} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: DIMENS.cardCorner,
    padding: DIMENS.cardPadding,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 4,
    minHeight: 28,
  },
  sectionTitle: {
    flexShrink: 1,
  },
  sectionAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    minHeight: 32,
  },
  sectionCard: {
    padding: 0,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 2,
  },
  headerText: {
    flex: 1,
  },
  desc: {
    marginTop: 2,
  },
  action: {
    flexShrink: 0,
  },
  body: {
    padding: 16,
    paddingTop: 12,
    gap: 12,
  },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    minHeight: 56,
  },
  listIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  listText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
});
