import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS, type SemanticPalette } from "../../theme/tokens";
import type { PartnerStatus } from "../../types/api";

export type ChipTone = "green" | "blue" | "violet" | "amber" | "red" | "gray";

export function chipColors(colors: SemanticPalette, tone: ChipTone): { bg: string; fg: string } {
  switch (tone) {
    case "green":
      return { bg: colors.successLight, fg: colors.success };
    case "blue":
      return { bg: colors.infoLight, fg: colors.info };
    case "violet":
      return { bg: colors.accentLight, fg: colors.accentPrimary };
    case "amber":
      return { bg: colors.warningLight, fg: colors.warning };
    case "red":
      return { bg: colors.errorLight, fg: colors.error };
    default:
      return { bg: colors.surfaceSecondary, fg: colors.foregroundSecondary };
  }
}

export function StatusChip({
  label,
  tone = "gray",
  dot = false,
  icon,
  style,
}: {
  label: string;
  tone?: ChipTone;
  /** Leading status dot (use for state chips, not counts). */
  dot?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const t = chipColors(colors, tone);

  return (
    <View
      style={[styles.chip, { backgroundColor: t.bg }, style]}
      accessible
      accessibilityLabel={label}
    >
      {dot ? <View style={[styles.dot, { backgroundColor: t.fg }]} /> : null}
      {icon}
      <Text style={[styles.text, { color: t.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export const PARTNER_STATUS_META: Record<PartnerStatus, { label: string; tone: ChipTone }> = {
  registered: { label: "Registered", tone: "blue" },
  activation_pending: { label: "Activation pending", tone: "amber" },
  activated: { label: "Activated", tone: "blue" },
  documents_pending: { label: "Documents pending", tone: "amber" },
  under_review: { label: "Under review", tone: "violet" },
  approved: { label: "Approved", tone: "green" },
  rejected: { label: "Not approved", tone: "red" },
  suspended: { label: "Suspended", tone: "red" },
  deactivated: { label: "Deactivated", tone: "gray" },
};

export function PartnerStatusBadge({ status }: { status?: PartnerStatus }) {
  const meta = status ? PARTNER_STATUS_META[status] : { label: "Pending", tone: "gray" as ChipTone };
  return <StatusChip label={meta.label} tone={meta.tone} dot />;
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
    flexShrink: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontFamily: FONTS.semibold,
    fontSize: 11.5,
    lineHeight: 15,
    flexShrink: 1,
  },
});
