import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ArrowRight, Building2, Phone } from "lucide-react-native";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";
import type { TrackedLead } from "../../types/api";
import { computeProtectionProgress } from "../../utils/leadRules";
import { leadNextAction, protectionCountdown, protectionStage, siteVisitLabel } from "../../utils/leadPresentation";
import { Avatar, ProgressBar } from "../ui/DataDisplay";
import { AppText } from "../ui/AppText";
import { StatusChip, chipColors } from "../ui/StatusChip";
import { cardSurface } from "../ui/surface";

/**
 * Lead card shared by Leads, Tracker and Dashboard.
 * Priority order: customer → project → protection stage → time remaining (the largest
 * figure, tinted when urgent) → next action → optional actions. No border rail; the card
 * uses the shared surface.
 * Every value comes from the server response; this component only formats it.
 */
export function LeadCard({
  lead,
  onPress,
  svExtensionDays,
  compact = false,
  actions,
  footer,
  testID,
}: {
  lead: TrackedLead;
  onPress?: () => void;
  svExtensionDays?: number;
  /** Dashboard variant: no next-action line, no actions row. */
  compact?: boolean;
  actions?: React.ReactNode;
  /** Extra line inside the card body (e.g. telecaller status on the Tracker). */
  footer?: React.ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  const stage = protectionStage(lead, svExtensionDays);
  const countdown = protectionCountdown(lead);
  const progress = computeProtectionProgress(lead);
  const sv = siteVisitLabel(lead);
  const countdownColor =
    countdown.tone === "amber" ? colors.warning : countdown.tone === "red" ? colors.error : colors.foregroundPrimary;
  const meterColor = chipColors(colors, progress.tone).fg;
  const next = compact ? null : leadNextAction(lead, svExtensionDays);
  const urgent = countdown.tone === "amber" || countdown.tone === "red";

  const a11y = `${lead.leadName}, ${lead.preferredProjectName}. ${stage.label}. ${countdown.primary}${
    countdown.secondary ? `, ${countdown.secondary}` : ""
  }. ${sv.label}.${next ? ` Next: ${next}` : ""}`;

  return (
    <View testID={testID} style={[styles.card, cardSurface(colors)]}>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? "button" : undefined}
        accessibilityLabel={a11y}
        accessibilityHint={onPress ? "Opens lead details and activity" : undefined}
        style={({ pressed }) => [styles.body, pressed && onPress ? { backgroundColor: colors.surfaceSecondary } : null]}
      >
        <View style={styles.identity}>
          <Avatar name={lead.leadName} size={38} tone={stage.tone} />
          <View style={styles.identityText}>
            <AppText variant="heading" numberOfLines={1}>
              {lead.leadName}
            </AppText>
            <View style={styles.metaRow}>
              <Building2 size={12} color={colors.foregroundMuted} />
              <AppText variant="bodySmall" tone="secondary" numberOfLines={1} style={styles.flexShrink}>
                {lead.preferredProjectName || "Project not set"}
              </AppText>
            </View>
          </View>
          <StatusChip label={stage.label} tone={stage.tone} dot />
        </View>

        <View style={styles.meterBlock}>
          <View style={styles.meterHead}>
            <Text style={[styles.countdown, { color: countdownColor }]} numberOfLines={1}>
              {countdown.primary}
            </Text>
            {countdown.secondary ? (
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {countdown.secondary}
              </AppText>
            ) : null}
          </View>
          <ProgressBar percent={progress.percentRemaining} color={meterColor} height={4} />
          {compact ? null : (
            <View style={styles.metaRow}>
              <Phone size={12} color={colors.foregroundMuted} />
              <Text style={[styles.mono, { color: colors.foregroundSecondary }]} numberOfLines={1}>
                {lead.mobileNumber}
              </Text>
              <View style={[styles.sep, { backgroundColor: colors.border }]} />
              <AppText
                variant="caption"
                tone={sv.tone === "green" ? "success" : sv.tone === "blue" ? "info" : "secondary"}
                numberOfLines={1}
                style={styles.flexShrink}
              >
                {sv.label}
              </AppText>
            </View>
          )}
        </View>

        {next ? (
          <View
            style={[
              styles.next,
              {
                backgroundColor: urgent ? colors.warningLight : colors.surfaceSecondary,
              },
            ]}
          >
            <ArrowRight size={14} color={urgent ? colors.warning : colors.info} />
            <AppText variant="bodySmall" tone="primary" style={styles.flexShrink}>
              {next}
            </AppText>
          </View>
        ) : null}
        {footer}
      </Pressable>
      {actions && !compact ? (
        <View style={[styles.actions, { borderTopColor: colors.borderLight }]}>{actions}</View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
  },
  body: {
    padding: 14,
    gap: 12,
    borderRadius: 16,
  },
  identity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  identityText: {
    flex: 1,
    gap: 2,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  flexShrink: {
    flexShrink: 1,
  },
  meterBlock: {
    gap: 7,
  },
  meterHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  countdown: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontVariant: ["tabular-nums"],
  },
  mono: {
    fontFamily: FONTS.monoRegular,
    fontSize: 12.5,
  },
  sep: {
    width: 1,
    height: 12,
    marginHorizontal: 4,
  },
  next: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  actions: {
    flexDirection: "row",
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
  },
});

/** Text-style action used inside LeadCard's action row (44dp tall). */
export function LeadCardAction({
  label,
  icon,
  onPress,
  disabled,
  accessibilityLabel,
}: {
  label: string;
  icon?: React.ReactNode;
  onPress: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        actionStyles.btn,
        {
          opacity: disabled ? 0.45 : 1,
          backgroundColor: pressed ? colors.surfaceSecondary : "transparent",
        },
      ]}
    >
      {icon}
      <Text style={[actionStyles.label, { color: colors.foregroundPrimary }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const actionStyles = StyleSheet.create({
  btn: {
    flex: 1,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 10,
    paddingHorizontal: 6,
  },
  label: {
    fontFamily: FONTS.semibold,
    fontSize: 13,
  },
});
