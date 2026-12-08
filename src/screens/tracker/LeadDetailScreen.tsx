import React, { useMemo } from "react";
import { Linking, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { ArrowRight, Check, Headphones, Pencil, Phone, Share2 } from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { useLeadTracker, useProtectionSettings } from "../../api/hooks";
import {
  AppButton,
  AppCard,
  AppText,
  Avatar,
  EmptyState,
  IconButton,
  InfoRow,
  ProgressBar,
  ScreenHeader,
  SectionCard,
  SkeletonList,
  StatusChip,
  chipColors,
} from "../../components/ui";
import type { ChipTone } from "../../components/ui";
import type { AppStackParamList } from "../../navigation/types";
import { useTheme } from "../../theme/ThemeProvider";
import { FONTS } from "../../theme/tokens";
import type { LeadTimelineEvent, TrackedLead } from "../../types/api";
import { computeProtectionProgress } from "../../utils/leadRules";
import {
  formatDayMonthYear,
  leadNextAction,
  protectionCountdown,
  protectionStage,
  siteVisitLabel,
} from "../../utils/leadPresentation";

const STAGE_CHIP: Record<string, ChipTone> = {
  submitted: "green",
  cp_registered: "green",
  protected: "green",
  assigned: "violet",
  call_logged: "blue",
  follow_up: "blue",
  sv_scheduled: "amber",
  sv_conducted: "green",
  extended: "blue",
  booked: "violet",
  expired: "red",
  protection_expired: "red",
  released: "gray",
  lost: "gray",
};

function humanize(s: string) {
  const t = s.replace(/_/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function LeadDetailScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const route = useRoute<RouteProp<AppStackParamList, "LeadDetail">>();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const { svExtensionDays } = useProtectionSettings();

  const tracker = useLeadTracker(token, {});
  const lead: TrackedLead | undefined = useMemo(() => {
    const live = tracker?.leads.find((l) => l._id === route.params.leadId);
    return live ?? route.params.lead;
  }, [tracker?.leads, route.params.leadId, route.params.lead]);

  if (!lead) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
        <ScreenHeader title="Lead" onBack={() => navigation.goBack()} />
        {tracker === undefined ? (
          <View style={styles.pad}>
            <SkeletonList count={3} />
          </View>
        ) : (
          <EmptyState
            title="Lead not found"
            description="It may have been removed, or it belongs to a different partner account."
            actionLabel="Go back"
            onAction={() => navigation.goBack()}
          />
        )}
      </View>
    );
  }

  const timeline: LeadTimelineEvent[] = lead.timeline ?? [];
  const isBooked = lead.protectionStatus === "booked";
  const stage = protectionStage(lead, svExtensionDays);
  const countdown = protectionCountdown(lead);
  const progress = computeProtectionProgress(lead);
  const sv = siteVisitLabel(lead);
  const next = leadNextAction(lead, svExtensionDays);
  const countdownColor =
    countdown.tone === "amber" ? colors.warning : countdown.tone === "red" ? colors.error : countdown.tone === "violet" ? colors.accentPrimary : colors.success;

  const shareSummary = async () => {
    try {
      await Share.share({
        message: `Lead: ${lead.leadName}\nMobile: +91 ${lead.mobileNumber}\nProject: ${lead.preferredProjectName}\nStatus: ${stage.label}\n${countdown.primary}${countdown.secondary ? ` (${countdown.secondary})` : ""}`,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const milestones = [
    { label: "Registered and protected", sub: formatDayMonthYear(lead.createdAt), done: true },
    {
      label: "Sales team follow-up",
      sub:
        lead.telecallerStage ||
        (lead.lastCallTimestamp ? `Last call ${formatDayMonthYear(lead.lastCallTimestamp)}` : "Waiting for first call"),
      done: Boolean(lead.lastCallTimestamp || lead.telecallerName),
    },
    {
      label: "Site visit",
      sub: lead.hasSiteVisit
        ? `Done ${lead.siteVisitConductedAt ? formatDayMonthYear(lead.siteVisitConductedAt) : ""}`.trim() +
          (lead.siteVisitExtensionDays ? ` · +${lead.siteVisitExtensionDays} days added` : "")
        : lead.siteVisitDate
          ? `Scheduled ${lead.siteVisitDate}`
          : `Not yet — adds ${lead.siteVisitExtensionDays ?? svExtensionDays} days of protection`,
      done: Boolean(lead.hasSiteVisit),
    },
    { label: "Booking", sub: isBooked ? "Booked — permanent credit" : "Not booked yet", done: isBooked },
  ];

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        title={lead.leadName}
        subtitle={lead.preferredProjectName}
        onBack={() => navigation.goBack()}
        rightAction={
          !isBooked ? (
            <IconButton
              variant="onBrand"
              icon={<Pencil size={18} color={colors.onHeader} />}
              onPress={() => navigation.navigate("EditLead", { lead })}
              accessibilityLabel="Edit lead details"
            />
          ) : undefined
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Identity + contact */}
        <AppCard style={styles.card}>
          <View style={styles.identity}>
            <Avatar name={lead.leadName} size={48} tone={stage.tone} />
            <View style={styles.flex1}>
              <AppText variant="title" numberOfLines={2}>
                {lead.leadName}
              </AppText>
              <Text style={[styles.mono, { color: colors.foregroundSecondary }]} selectable>
                +91 {lead.mobileNumber}
              </Text>
            </View>
          </View>
          <View style={styles.chipRow}>
            <StatusChip label={stage.label} tone={stage.tone} dot />
            <StatusChip label={sv.label} tone={sv.tone} />
            {lead.crmReferenceNumber ? <StatusChip label={`CRM ${lead.crmReferenceNumber}`} tone="gray" /> : null}
          </View>
          <View style={styles.actionRow}>
            <AppButton
              title="Call"
              compact
              icon={<Phone size={16} color={colors.onAccent} />}
              onPress={() => void Linking.openURL(`tel:${lead.mobileNumber}`)}
              style={styles.flex1}
            />
            <AppButton
              title="Share"
              variant="secondary"
              compact
              icon={<Share2 size={16} color={colors.foregroundPrimary} />}
              onPress={shareSummary}
              style={styles.flex1}
            />
          </View>
        </AppCard>

        {/* Protection */}
        <SectionCard title="Protection">
          <View style={styles.countRow}>
            <Text style={[styles.countdown, { color: countdownColor }]}>{countdown.primary}</Text>
            {countdown.secondary ? (
              <AppText variant="bodySmall" tone="secondary">
                {countdown.secondary}
              </AppText>
            ) : null}
          </View>
          <ProgressBar percent={progress.percentRemaining} color={chipColors(colors, progress.tone).fg} height={8} />
          <View>
            <InfoRow label="Registered" value={formatDayMonthYear(lead.createdAt)} mono />
            <InfoRow
              label="Protection window"
              value={lead.totalLockDays ? `${lead.totalLockDays} days` : undefined}
              mono
            />
            <InfoRow label="Protected until" value={formatDayMonthYear(lead.protectionExpiresAt)} mono divider={false} />
          </View>
          <View
            style={[
              styles.next,
              { backgroundColor: countdown.tone === "amber" ? colors.warningLight : colors.surfaceSecondary },
            ]}
          >
            <ArrowRight size={16} color={countdown.tone === "amber" ? colors.warning : colors.foregroundSecondary} />
            <View style={styles.flex1}>
              <AppText variant="caption" tone="secondary">
                Next step
              </AppText>
              <AppText variant="bodySmall">{next}</AppText>
            </View>
          </View>
        </SectionCard>

        {/* Milestones */}
        <SectionCard title="Progress">
          <View>
            {milestones.map((m, idx) => (
              <View key={m.label} style={styles.mRow}>
                <View style={styles.mTrack}>
                  <View
                    style={[
                      styles.mDot,
                      m.done
                        ? { backgroundColor: colors.success, borderColor: colors.success }
                        : { backgroundColor: colors.surfacePrimary, borderColor: colors.borderStrong },
                    ]}
                  >
                    {m.done ? <Check size={12} color={colors.onAccent} strokeWidth={3} /> : null}
                  </View>
                  {idx < milestones.length - 1 ? (
                    <View style={[styles.mLine, { backgroundColor: m.done ? colors.success : colors.border }]} />
                  ) : null}
                </View>
                <View style={styles.mBody}>
                  <AppText variant="subheading" tone={m.done ? "primary" : "secondary"}>
                    {m.label}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {m.sub}
                  </AppText>
                </View>
              </View>
            ))}
          </View>
        </SectionCard>

        {/* Sales follow-up: only real server data, no placeholders. */}
        {lead.telecallerName || lead.lastCallNotes || lead.nextFollowUpDate ? (
          <SectionCard title="Sales follow-up">
            <View style={styles.identity}>
              <View style={[styles.teleIcon, { backgroundColor: colors.accentLight }]}>
                <Headphones size={18} color={colors.accentPrimary} />
              </View>
              <View style={styles.flex1}>
                <AppText variant="subheading">{lead.telecallerName || "Sales team"}</AppText>
                {lead.telecallerDesignation ? (
                  <AppText variant="caption" tone="secondary">
                    {lead.telecallerDesignation}
                  </AppText>
                ) : null}
              </View>
            </View>
            {lead.telecallerStage ? <StatusChip label={lead.telecallerStage} tone="violet" /> : null}
            {lead.lastCallNotes ? (
              <View style={[styles.note, { backgroundColor: colors.surfaceSecondary }]}>
                <AppText variant="caption" tone="secondary">
                  Latest call note
                  {lead.lastCallTimestamp ? ` · ${formatDayMonthYear(lead.lastCallTimestamp)}` : ""}
                </AppText>
                <AppText variant="bodySmall">{lead.lastCallNotes}</AppText>
              </View>
            ) : null}
            {lead.nextFollowUpDate ? (
              <InfoRow label="Next follow-up" value={lead.nextFollowUpDate} mono divider={false} />
            ) : null}
          </SectionCard>
        ) : null}

        {/* Customer details */}
        <SectionCard title="Customer details">
          <View>
            <InfoRow label="Project" value={lead.preferredProjectName} />
            <InfoRow label="Alternate mobile" value={lead.alternateNumber ? `+91 ${lead.alternateNumber}` : undefined} mono />
            <InfoRow label="Email" value={lead.email} />
            <InfoRow label="City / area" value={lead.location} />
            <InfoRow label="Budget" value={lead.budget} />
            <InfoRow label="Property type" value={lead.propertyType} />
            <InfoRow label="Requirement" value={lead.requirement} />
            <InfoRow label="Submitted by" value={lead.executiveName} />
            <InfoRow label="Remarks" value={lead.remarks} stacked divider={false} />
          </View>
        </SectionCard>

        {/* Activity */}
        <SectionCard title="Activity" action={<StatusChip label={`${timeline.length}`} tone="gray" />}>
          {timeline.length === 0 ? (
            <EmptyState
              compact
              title="No activity yet"
              description="Calls, site visits and status changes appear here as the sales team works on this lead."
            />
          ) : (
            <View>
              {timeline.map((evt, idx) => {
                const tone = STAGE_CHIP[evt.stage] ?? "gray";
                const dot = chipColors(colors, tone).fg;
                return (
                  <View key={evt.id || String(idx)} style={styles.tRow}>
                    <View style={styles.tTrack}>
                      <View style={[styles.tDot, { backgroundColor: dot }]} />
                      {idx < timeline.length - 1 ? (
                        <View style={[styles.tLine, { backgroundColor: colors.border }]} />
                      ) : null}
                    </View>
                    <View style={styles.tBody}>
                      <Text style={[styles.tDate, { color: colors.foregroundMuted }]}>
                        {[evt.day, evt.date, evt.time].filter(Boolean).join(" · ")}
                      </Text>
                      <AppText variant="subheading">{evt.title}</AppText>
                      {evt.description ? (
                        <AppText variant="bodySmall" tone="secondary">
                          {evt.description}
                        </AppText>
                      ) : null}
                      <View style={styles.tMeta}>
                        {evt.stage ? <StatusChip label={humanize(evt.stage)} tone={tone} /> : null}
                        {evt.actor ? (
                          <AppText variant="caption" tone="muted" style={styles.flex1} numberOfLines={1}>
                            {evt.actor}
                            {evt.actorRole ? ` · ${evt.actorRole}` : ""}
                          </AppText>
                        ) : null}
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </SectionCard>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  pad: { padding: 16 },
  scroll: { padding: 16, gap: 14 },
  flex1: { flex: 1 },
  card: { padding: 16, gap: 14 },
  identity: { flexDirection: "row", alignItems: "center", gap: 12 },
  mono: { fontFamily: FONTS.monoRegular, fontSize: 14, marginTop: 2 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  actionRow: { flexDirection: "row", gap: 10 },
  countRow: { gap: 2 },
  countdown: { fontFamily: FONTS.monoSemibold, fontSize: 24, lineHeight: 30 },
  next: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    padding: 12,
  },
  mRow: { flexDirection: "row", gap: 12, minHeight: 52 },
  mTrack: { alignItems: "center", width: 22 },
  mDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  mLine: { width: 2, flex: 1, marginVertical: 3 },
  mBody: { flex: 1, paddingBottom: 12, gap: 2 },
  teleIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  note: { borderRadius: 12, padding: 12, gap: 4 },
  tRow: { flexDirection: "row", gap: 12 },
  tTrack: { alignItems: "center", width: 12, paddingTop: 5 },
  tDot: { width: 10, height: 10, borderRadius: 5 },
  tLine: { width: 2, flex: 1, marginTop: 4 },
  tBody: { flex: 1, paddingBottom: 16, gap: 3 },
  tDate: { fontFamily: FONTS.monoRegular, fontSize: 11.5 },
  tMeta: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
});
