import React, { useMemo } from "react";
import { Image, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  BadgePercent,
  Bell,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileUp,
  Plus,
  Route,
  ShieldCheck,
  Upload,
} from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { useDocuments, useLeadTracker, useNotifications, useProtectionSettings } from "../../api/hooks";
import { LeadCard } from "../../components/leads/LeadCard";
import {
  AppButton,
  AppText,
  Avatar,
  EmptyState,
  HeaderChip,
  IconButton,
  ListRow,
  MetricTile,
  NoticeBanner,
  PartnerStatusBadge,
  ScreenHeader,
  SectionCard,
  SectionHeader,
  SkeletonList,
  StepProgress,
  cardSurface,
  useTabBarInset,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeProvider";
import { isLeadActive } from "../../utils/leadPresentation";
import { submitBlockedReason } from "../../utils/partnerRules";
import { LeadAndDocumentStatus, LeadPermissionNotice } from "../../components/leads/LeadPermissionNotice";
import { useLeadAccess } from "../../hooks/useLeadAccess";
import { referenceCode } from "../../utils/validation";
import type { AppStackParamList } from "../../navigation/types";
import type { PartnerStatus } from "../../types/api";

const BRAND_MARK = require("../../../assets/brand-mark.png");

const VERIFICATION_STEPS = [
  { label: "Registered" },
  { label: "Activated" },
  { label: "Documents" },
  { label: "Review" },
  { label: "Approved" },
];

/** Server status → stepper position and a plain-language line. */
const STATUS_META: Record<PartnerStatus, { step: number; note: string }> = {
  registered: { step: 0, note: "Your registration is being reviewed." },
  activation_pending: { step: 1, note: "Activate your account to continue." },
  activated: { step: 2, note: "Upload your KYC documents for approval." },
  documents_pending: { step: 2, note: "Upload your KYC documents for approval." },
  under_review: { step: 3, note: "Your documents are being reviewed." },
  approved: { step: 5, note: "Verified. Your leads are protected." },
  rejected: { step: -1, note: "Your application was not approved." },
  suspended: { step: -1, note: "Your account is on hold. Contact your CPM." },
  deactivated: { step: -1, note: "Your account is deactivated. Contact your CPM." },
};

function prettyDocType(t: string) {
  const s = t.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function DashboardScreen() {
  const { colors } = useTheme();
  const tabBarInset = useTabBarInset();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { token, partner, partnerId } = useAuth();
  const { svExtensionDays, initialDays } = useProtectionSettings();

  const trackerData = useLeadTracker(token);
  const documents = useDocuments(partnerId);
  const notifData = useNotifications(token);

  const leads = trackerData?.leads;
  const stats = trackerData?.stats;
  const unreadCount = notifData?.unreadCount ?? 0;
  const loading = leads === undefined;

  // Prefer server-computed stats; fall back to counting the same server-provided lead list.
  const totalLeads = stats?.total ?? leads?.length ?? 0;
  const activeCount = stats?.active ?? leads?.filter((l) => isLeadActive(l)).length ?? 0;
  const svConducted = stats?.svConducted ?? leads?.filter((l) => l.hasSiteVisit).length ?? 0;
  const bookedCount = stats?.converted ?? leads?.filter((l) => l.protectionStatus === "booked").length ?? 0;

  // Server flags leads expiring within its window (isExpiringSoon); never hard-code days here.
  const expiringSoonLeads = useMemo(
    () => (leads ?? []).filter((l) => l.isExpiringSoon && !l.hasSiteVisit),
    [leads],
  );

  const waitingReviewDocs = useMemo(
    () => documents?.filter((d) => d.status === "pending" || Boolean(d.pendingFileName)) ?? [],
    [documents],
  );
  const rejectedDocs = useMemo(() => documents?.filter((d) => d.status === "rejected") ?? [], [documents]);
  const documentsMissing =
    partner?.status === "documents_pending" ||
    (documents !== undefined && documents.length === 0 && partner?.status !== "approved");

  const actionCount = expiringSoonLeads.length + rejectedDocs.length + (documentsMissing ? 1 : 0);
  const statusInfo = partner ? STATUS_META[partner.status] : undefined;
  const leadAccess = useLeadAccess();
  const canSubmit = leadAccess.canSubmitLeads;

  const displayName = partner?.companyName || partner?.contactPerson || "";

  const recentLeads = useMemo(
    () => [...(leads ?? [])].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)).slice(0, 3),
    [leads],
  );

  // One clear next step, derived from real server state (status, documents, expiring leads).
  const nextAction = useMemo((): NextAction | null => {
    if (!partner) return null;
    const blocked = ["rejected", "suspended", "deactivated"].includes(partner.status);
    if (blocked) return null;
    if (rejectedDocs.length > 0)
      return { title: "Re-upload a rejected document", hint: "Your CPM needs a clear copy", target: "Documents" };
    if (documentsMissing)
      return {
        title: "Upload your KYC documents",
        hint: leadAccess.viaException ? "Leads are allowed for now; documents are still needed" : "Needed before approval",
        target: "Documents",
      };
    if (partner.status !== "approved")
      return { title: "See what's left for approval", hint: statusInfo?.note ?? "", target: "Profile" };
    if (expiringSoonLeads.length > 0)
      return {
        title: `Book a site visit for ${expiringSoonLeads.length} expiring ${expiringSoonLeads.length === 1 ? "lead" : "leads"}`,
        hint: `Each visit adds ${svExtensionDays} days of protection`,
        target: "Tracker",
      };
    if (!partner.address || !partner.city || !partner.pincode)
      return { title: "Add your office address", hint: "Complete your partner profile", target: "Profile" };
    if (canSubmit) return { title: "Register a new buyer lead", hint: `Protected for ${initialDays} days`, target: "SubmitLead" };
    return null;
  }, [partner, rejectedDocs.length, documentsMissing, statusInfo, expiringSoonLeads.length, svExtensionDays, canSubmit, initialDays, leadAccess.viaException]);

  const runNextAction = (a: NextAction) => {
    if (a.target === "Tracker") navigation.navigate("MainTabs", { screen: "TrackerTab" });
    else if (a.target === "SubmitLead") navigation.navigate("SubmitLead", { mode: "manual" });
    else navigation.navigate(a.target);
  };

  const statusTone = partner ? STATUS_DOT[partner.status] : undefined;

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        large
        kicker="Dashboard"
        title={displayName || "Welcome"}
        subtitle={
          partner?.companyName && partner.contactPerson && partner.companyName !== partner.contactPerson
            ? partner.contactPerson
            : "Manju Groups channel partner"
        }
        subtitleLines={1}
        leading={
          <Pressable
            onPress={() => navigation.navigate("Profile")}
            accessibilityRole="button"
            accessibilityLabel="Open your profile"
            hitSlop={6}
            testID="dashboard-profile-photo"
            style={({ pressed }) => [styles.avatarRing, { opacity: pressed ? 0.8 : 1 }]}
          >
            {displayName ? (
              <Avatar name={displayName} uri={partner?.profileImageUrl} size={48} tone="blue" />
            ) : (
              <View style={styles.brandFallback}>
                <Image source={BRAND_MARK} style={styles.brandFallbackImg} resizeMode="contain" />
              </View>
            )}
          </Pressable>
        }
        rightAction={
          <IconButton
            variant="onBrand"
            icon={<Bell size={20} color={colors.onHeader} />}
            onPress={() => navigation.navigate("Notifications")}
            accessibilityLabel="Notifications"
            badge={unreadCount}
          />
        }
      >
        {partner ? (
          <View style={styles.heroChips}>
            <HeaderChip label={PARTNER_STATUS_LABEL[partner.status]} dotColor={statusTone} />
            <HeaderChip label={referenceCode(partner._id)} />
          </View>
        ) : null}
        {nextAction ? (
          <Pressable
            onPress={() => runNextAction(nextAction)}
            accessibilityRole="button"
            accessibilityLabel={`Next step: ${nextAction.title}`}
            testID="dashboard-next-action"
            style={({ pressed }) => [styles.nextAction, { opacity: pressed ? 0.88 : 1 }]}
          >
            <View style={styles.nextIcon}>
              <ArrowRight size={16} color="#0B61CA" />
            </View>
            <View style={styles.flex1}>
              <AppText variant="overline" style={styles.nextKicker}>
                Next step
              </AppText>
              <AppText variant="subheading" numberOfLines={1} style={styles.nextTitle}>
                {nextAction.title}
              </AppText>
              {nextAction.hint ? (
                <AppText variant="caption" numberOfLines={1} style={styles.nextHint}>
                  {nextAction.hint}
                </AppText>
              ) : null}
            </View>
            <ChevronRight size={18} color="#0B61CA" />
          </Pressable>
        ) : null}
      </ScreenHeader>
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: tabBarInset }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Account status: shown until approved. */}
        {partner && statusInfo && partner.status !== "approved" ? (
          <SectionCard title="Account status" action={<PartnerStatusBadge status={partner.status} />}>
            {statusInfo.step < 0 ? (
              <NoticeBanner
                tone="red"
                title={statusInfo.note}
                description={partner.status === "rejected" && partner.rejectionReason ? partner.rejectionReason : undefined}
              />
            ) : (
              <>
                <StepProgress steps={VERIFICATION_STEPS} current={statusInfo.step} />
                <AppText variant="bodySmall" tone="secondary">
                  {statusInfo.note}
                </AppText>
                {/* Lead permission and document status are separate: an exception is not approval. */}
                <LeadAndDocumentStatus />
              </>
            )}
          </SectionCard>
        ) : null}

        {/* Leads allowed by the CPM exception: say so, and that documents are still owed. */}
        <LeadPermissionNotice showBlocked={false} onOpenDocuments={() => navigation.navigate("Documents")} />

        {/* KPIs: protection is the figure partners act on, so it leads and is tinted. */}
        <View>
          <SectionHeader title="Your leads at a glance" />
          <View style={styles.kpiGrid}>
            <MetricTile
              label="Protected now"
              value={activeCount}
              hint={`${initialDays}-day window`}
              tone="green"
              tinted
              loading={loading}
              onPress={() => navigation.navigate("MainTabs", { screen: "TrackerTab" })}
              style={styles.kpi}
            />
            <MetricTile
              label="Total leads"
              value={totalLeads}
              hint="Submitted by you"
              tone="blue"
              loading={loading}
              onPress={() => navigation.navigate("MainTabs", { screen: "LeadsTab" })}
              style={styles.kpi}
            />
            <MetricTile
              label="Site visits"
              value={svConducted}
              hint={`+${svExtensionDays} days each`}
              tone="blue"
              loading={loading}
              style={styles.kpi}
            />
            <MetricTile
              label="Booked"
              value={bookedCount}
              hint="Permanent credit"
              tone="violet"
              loading={loading}
              style={styles.kpi}
            />
          </View>
        </View>

        {/* Needs attention */}
        <SectionCard
          title="Needs your attention"
          description={actionCount === 0 ? undefined : "Act on these to keep leads protected and your account moving."}
          flush
          action={
            actionCount > 0 ? (
              <View style={[styles.countPill, { backgroundColor: colors.warningLight }]}>
                <AppText variant="label" tone="warning">
                  {actionCount}
                </AppText>
              </View>
            ) : undefined
          }
        >
          {loading && documents === undefined ? (
            <View style={styles.pad}>
              <SkeletonList count={2} />
            </View>
          ) : actionCount === 0 ? (
            <View style={styles.caughtUp}>
              <CheckCircle2 size={18} color={colors.success} />
              <AppText variant="bodySmall" tone="secondary" style={styles.flex1}>
                You're all caught up. No leads are about to lose protection.
              </AppText>
            </View>
          ) : (
            <View>
              {documentsMissing ? (
                <ListRow
                  icon={<Upload size={16} color={colors.warning} />}
                  title="Upload your KYC documents"
                  subtitle="Needed before your account can be approved"
                  onPress={() => navigation.navigate("Documents")}
                  showChevron
                  divider
                />
              ) : null}
              {rejectedDocs.map((d) => (
                <ListRow
                  key={d._id}
                  icon={<AlertTriangle size={16} color={colors.error} />}
                  title={`${prettyDocType(d.documentType)} was rejected`}
                  subtitle="Upload a clear, readable copy"
                  onPress={() => navigation.navigate("Documents")}
                  showChevron
                  divider
                />
              ))}
              {expiringSoonLeads.slice(0, 4).map((lead) => (
                <ListRow
                  key={lead._id}
                  icon={<Clock size={16} color={colors.warning} />}
                  title={`${lead.leadName} · ${lead.daysLeft} ${lead.daysLeft === 1 ? "day" : "days"} left`}
                  subtitle={`${lead.preferredProjectName} — a site visit adds ${lead.siteVisitExtensionDays ?? svExtensionDays} days`}
                  onPress={() => navigation.navigate("LeadDetail", { leadId: lead._id, lead })}
                  showChevron
                  divider
                />
              ))}
            </View>
          )}
          {waitingReviewDocs.length > 0 ? (
            <View style={[styles.waiting, { borderTopColor: colors.border }]}>
              <AppText variant="caption" tone="secondary">
                {waitingReviewDocs.length} {waitingReviewDocs.length === 1 ? "document is" : "documents are"} waiting
                for review by the CPM team. Nothing to do.
              </AppText>
            </View>
          ) : null}
        </SectionCard>

        {/* What you can do: explains the app and doubles as quick actions. */}
        <View>
          <SectionHeader title="What you can do" />
          <View style={styles.featureGrid}>
            <FeatureTile
              icon={<Plus size={18} color={canSubmit ? colors.onAccent : colors.foregroundMuted} />}
              iconBg={canSubmit ? colors.buttonPrimary : colors.surfaceSecondary}
              title="Register a lead"
              hint={`Protect a buyer for ${initialDays} days`}
              disabled={!canSubmit}
              onPress={() => navigation.navigate("SubmitLead", { mode: "manual" })}
              testID="feature-new-lead"
            />
            <FeatureTile
              icon={<ShieldCheck size={18} color={colors.success} />}
              iconBg={colors.successLight}
              title="Monitor protection"
              hint="Days left and expiring leads"
              onPress={() => navigation.navigate("MainTabs", { screen: "TrackerTab" })}
            />
            <FeatureTile
              icon={<Route size={18} color={colors.info} />}
              iconBg={colors.infoLight}
              title="Track progress"
              hint="Site visits, stages, activity"
              onPress={() => navigation.navigate("MainTabs", { screen: "LeadsTab" })}
            />
            <FeatureTile
              icon={<BadgePercent size={18} color={colors.accentPrimary} />}
              iconBg={colors.accentLight}
              title="View project rates"
              hint="Commission rules per project"
              onPress={() => navigation.navigate("MainTabs", { screen: "CommissionsTab" })}
            />
            <FeatureTile
              icon={<FileUp size={18} color={canSubmit ? colors.info : colors.foregroundMuted} />}
              iconBg={canSubmit ? colors.infoLight : colors.surfaceSecondary}
              title="Import leads"
              hint="Upload a spreadsheet"
              disabled={!canSubmit}
              onPress={() => navigation.navigate("SubmitLead", { mode: "import" })}
            />
            <FeatureTile
              icon={<BadgeCheck size={18} color={colors.foregroundSecondary} />}
              iconBg={colors.surfaceSecondary}
              title={partner?.status === "approved" ? "Profile & KYC" : "Get verified"}
              hint={partner?.status === "approved" ? "Address, documents and bank" : "Profile, KYC and bank"}
              onPress={() => navigation.navigate("Profile")}
            />
          </View>
          {!canSubmit && partner ? (
            <AppText variant="caption" tone="secondary" style={styles.blockedNote}>
              {leadAccess.blockedReason ?? submitBlockedReason(partner.status)}
            </AppText>
          ) : null}
        </View>

        {/* Recent leads */}
        <SectionHeader
          title="Recent leads"
          count={loading ? undefined : totalLeads}
          actionLabel={totalLeads > 0 ? "See all" : undefined}
          onAction={() => navigation.navigate("MainTabs", { screen: "LeadsTab" })}
        />
        {loading ? (
          <SkeletonList count={2} />
        ) : recentLeads.length === 0 ? (
          <View style={[styles.emptyCard, cardSurface(colors)]}>
            <EmptyState
              compact
              title="No leads yet"
              description={`Register a customer to protect them under your account for ${initialDays} days.`}
              actionLabel={canSubmit ? "Submit a lead" : undefined}
              onAction={canSubmit ? () => navigation.navigate("SubmitLead", { mode: "manual" }) : undefined}
            />
          </View>
        ) : (
          <View style={styles.leadList}>
            {recentLeads.map((lead) => (
              <LeadCard
                key={lead._id}
                lead={lead}
                compact
                svExtensionDays={svExtensionDays}
                onPress={() => navigation.navigate("LeadDetail", { leadId: lead._id, lead })}
              />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

type NextAction = {
  title: string;
  hint: string;
  target: "Documents" | "Profile" | "Tracker" | "SubmitLead";
};

const PARTNER_STATUS_LABEL: Record<PartnerStatus, string> = {
  registered: "Registered",
  activation_pending: "Activation pending",
  activated: "Activated",
  documents_pending: "Documents pending",
  under_review: "Under review",
  approved: "Approved partner",
  rejected: "Not approved",
  suspended: "Suspended",
  deactivated: "Deactivated",
};

/** Status dot colours chosen for contrast on the blue header. */
const STATUS_DOT: Record<PartnerStatus, string> = {
  registered: "#FCD34D",
  activation_pending: "#FCD34D",
  activated: "#FCD34D",
  documents_pending: "#FCD34D",
  under_review: "#FCD34D",
  approved: "#4ADE80",
  rejected: "#FCA5A5",
  suspended: "#FCA5A5",
  deactivated: "#FCA5A5",
};

/** Capability tile: neutral surface, small semantic icon, title and one-line explanation. */
export function FeatureTile({
  icon,
  iconBg,
  title,
  hint,
  onPress,
  disabled = false,
  testID,
}: {
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  hint: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${hint}`}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.feature,
        cardSurface(colors),
        { opacity: disabled ? 0.55 : 1, backgroundColor: pressed ? colors.surfaceSecondary : colors.surfacePrimary },
      ]}
    >
      <View style={[styles.featureIcon, { backgroundColor: iconBg }]}>{icon}</View>
      <View style={styles.flex1}>
        <AppText variant="subheading" numberOfLines={1}>
          {title}
        </AppText>
        <AppText variant="caption" tone="secondary" numberOfLines={2}>
          {hint}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 16,
  },
  flex1: { flex: 1 },
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  kpi: {
    flexBasis: "47%",
    flexGrow: 1,
  },
  featureGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  feature: {
    flexBasis: "47%",
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    minHeight: 68,
  },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  heroChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  nextAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 56,
  },
  nextIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#E0ECFB",
    alignItems: "center",
    justifyContent: "center",
  },
  nextKicker: { color: "#02499D" },
  nextTitle: { color: "#101828" },
  nextHint: { color: "#475467" },
  avatarRing: {
    borderRadius: 28,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.85)",
  },
  brandFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  brandFallbackImg: {
    width: 34,
    height: 13,
  },
  blockedNote: {
    marginTop: 8,
  },
  countPill: {
    minWidth: 28,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  pad: { padding: 12 },
  caughtUp: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 0,
    paddingBottom: 14,
  },
  waiting: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  leadList: {
    gap: 10,
  },
  emptyCard: {
    borderRadius: 16,
  },
});
