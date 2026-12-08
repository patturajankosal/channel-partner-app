import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { AlertCircle, CheckCircle2, Clock, Info, TriangleAlert } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { AppText } from "./AppText";

export type NoticeTone = "green" | "blue" | "amber" | "red" | "purple" | "gray";

/** Inline message block: tinted surface, tone-coloured leading rail and icon, optional actions. */
export function NoticeBanner({
  tone = "blue",
  title,
  description,
  children,
  icon,
  style,
}: {
  tone?: NoticeTone;
  title: string;
  description?: string;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();

  const toneMap: Record<NoticeTone, { bg: string; fg: string; Icon: typeof Info }> = {
    green: { bg: colors.successLight, fg: colors.success, Icon: CheckCircle2 },
    blue: { bg: colors.infoLight, fg: colors.info, Icon: Clock },
    amber: { bg: colors.warningLight, fg: colors.warning, Icon: TriangleAlert },
    red: { bg: colors.errorLight, fg: colors.error, Icon: AlertCircle },
    purple: { bg: colors.accentLight, fg: colors.accentPrimary, Icon: Info },
    gray: { bg: colors.surfaceSecondary, fg: colors.foregroundSecondary, Icon: Info },
  };

  const t = toneMap[tone];
  const Icon = t.Icon;

  return (
    <View
      accessibilityRole={tone === "red" || tone === "amber" ? "alert" : undefined}
      style={[styles.box, { backgroundColor: t.bg, borderLeftColor: t.fg }, style]}
    >
      <View style={styles.row}>
        <View style={styles.icon}>{icon ?? <Icon size={18} color={t.fg} />}</View>
        <View style={styles.content}>
          <AppText variant="subheading">{title}</AppText>
          {description ? (
            <AppText variant="bodySmall" tone="secondary">
              {description}
            </AppText>
          ) : null}
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: 12,
    borderLeftWidth: 3,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  icon: {
    marginTop: 1,
  },
  content: {
    flex: 1,
    gap: 3,
  },
});
