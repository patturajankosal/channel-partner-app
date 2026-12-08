import React, { useMemo, useState } from "react";
import { FlatList, Linking, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Headphones, History, Phone, Plus, ShieldCheck } from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { useLeadTracker, useProtectionSettings } from "../../api/hooks";
import { LeadCard, LeadCardAction } from "../../components/leads/LeadCard";
import {
  AppButton,
  AppCard,
  AppText,
  EmptyState,
  FilterChips,
  IconButton,
  MetricTile,
  ScreenHeader,
  SearchBar,
  SkeletonList,
  useTabBarInset,
} from "../../components/ui";
import type { AppStackParamList } from "../../navigation/types";
import { useTheme } from "../../theme/ThemeProvider";
import type { TrackedLead } from "../../types/api";
import { useLeadAccess } from "../../hooks/useLeadAccess";

type StageFilter = "all" | "protected" | "sv_conducted" | "extended" | "booked" | "expired";

export function LeadTrackerScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { colors } = useTheme();
  const tabBarInset = useTabBarInset();
  const { token, partner } = useAuth();
  const { initialDays, svExtensionDays } = useProtectionSettings();

  const [searchTerm, setSearchTerm] = useState("");
  const [stageFilter, setStageFilter] = useState<StageFilter>("all");

  // Server-side search + stage filtering (cpLeads.getLeadTracker).
  const trackerData = useLeadTracker(token, {
    searchTerm: searchTerm.trim() || undefined,
    stageFilter: stageFilter === "all" ? undefined : stageFilter,
  });

  // Unfiltered query so the chips and KPIs always show stable totals.
  const allTracker = useLeadTracker(token, {});

  const counts = useMemo(() => {
    const all = allTracker?.leads ?? [];
    return {
      all: all.length,
      protected: all.filter((l) => l.protectionStatus === "protected" || l.protectionStatus === "cp_registered").length,
      sv_conducted: all.filter((l) => l.hasSiteVisit || l.protectionStatus === "sv_conducted").length,
      extended: all.filter((l) => l.protectionStatus === "extended").length,
      booked: all.filter((l) => l.protectionStatus === "booked").length,
      expired: all.filter(
        (l) => l.isExpired || l.protectionStatus === "protection_expired" || l.protectionStatus === "released",
      ).length,
    };
  }, [allTracker]);

  const leads = trackerData?.leads ?? [];
  const stats = allTracker?.stats;
  const statsLoading = allTracker === undefined;

  const canSubmit = useLeadAccess().canSubmitLeads;
  const filtering = Boolean(searchTerm.trim()) || stageFilter !== "all";

  const openCall = (mobile: string) => {
    void Linking.openURL(`tel:${mobile}`);
  };

  const renderLead = ({ item: lead }: { item: TrackedLead }) => (
    <LeadCard
      lead={lead}
      svExtensionDays={svExtensionDays}
      onPress={() => navigation.navigate("LeadDetail", { leadId: lead._id, lead })}
      footer={
        lead.telecallerName || lead.telecallerStage ? (
          <View style={styles.telecaller}>
            <Headphones size={14} color={colors.foregroundMuted} />
            <AppText variant="caption" tone="secondary" numberOfLines={1} style={styles.flex1}>
              {[lead.telecallerName, lead.telecallerStage].filter(Boolean).join(" · ")}
            </AppText>
          </View>
        ) : null
      }
      actions={
        <>
          <LeadCardAction
            label="Call"
            accessibilityLabel={`Call ${lead.leadName}`}
            icon={<Phone size={16} color={colors.foregroundSecondary} />}
            onPress={() => openCall(lead.mobileNumber)}
          />
          <LeadCardAction
            label="Activity"
            accessibilityLabel={`Open ${lead.leadName}'s activity timeline`}
            icon={<History size={16} color={colors.foregroundSecondary} />}
            onPress={() => navigation.navigate("LeadDetail", { leadId: lead._id, lead })}
          />
        </>
      }
    />
  );

  const header = (
    <View style={styles.headerBlock}>
      <View style={styles.kpiRow}>
        <MetricTile
          label="Protected"
          value={stats?.active ?? 0}
          tone="green"
          tinted={!stats?.expiringSoon}
          loading={statsLoading}
          style={styles.kpi}
        />
        <MetricTile
          label="Expiring ≤7d"
          value={stats?.expiringSoon ?? 0}
          tone={stats && stats.expiringSoon > 0 ? "amber" : "gray"}
          tinted={Boolean(stats && stats.expiringSoon > 0)}
          loading={statsLoading}
          style={styles.kpi}
        />
      </View>
      <View style={styles.kpiRow}>
        <MetricTile label="Site visits" value={stats?.svConducted ?? 0} tone="blue" loading={statsLoading} style={styles.kpi} />
        <MetricTile label="Booked" value={stats?.converted ?? 0} tone="violet" loading={statsLoading} style={styles.kpi} />
      </View>

      <SearchBar value={searchTerm} onChangeText={setSearchTerm} placeholder="Search name, mobile or project" />
      <FilterChips<StageFilter>
        selected={stageFilter}
        onSelect={setStageFilter}
        items={[
          { value: "all", label: "All", count: counts.all },
          { value: "protected", label: "Protected", count: counts.protected },
          { value: "sv_conducted", label: "Site visit done", count: counts.sv_conducted },
          { value: "extended", label: "Extended", count: counts.extended },
          { value: "booked", label: "Booked", count: counts.booked },
          { value: "expired", label: "Expired", count: counts.expired },
        ]}
      />
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        large
        kicker="Tracker"
        title="Protection & activity"
        subtitle={`New leads are protected for ${initialDays} days. Each site visit adds ${svExtensionDays} days.`}
        rightAction={
          canSubmit ? (
            <IconButton
              variant="onBrand"
              icon={<Plus size={20} color={colors.onHeader} />}
              onPress={() => navigation.navigate("SubmitLead")}
              accessibilityLabel="Submit a new lead"
            />
          ) : undefined
        }
      />
      <FlatList
        data={trackerData === undefined ? [] : leads}
        keyExtractor={(item) => item._id}
        renderItem={renderLead}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.list, { paddingBottom: tabBarInset }]}
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        ListEmptyComponent={
          trackerData === undefined ? (
            <SkeletonList count={3} />
          ) : (
            <AppCard>
              <EmptyState
                icon={<ShieldCheck size={22} color={colors.foregroundMuted} />}
                title={filtering ? "No matching leads" : "Nothing to track yet"}
                description={
                  filtering
                    ? "Try a different search or stage."
                    : "Submitted leads appear here with their protection countdown and activity."
                }
                actionLabel={filtering ? "Clear search and filters" : canSubmit ? "Submit a lead" : undefined}
                onAction={
                  filtering
                    ? () => {
                        setSearchTerm("");
                        setStageFilter("all");
                      }
                    : canSubmit
                      ? () => navigation.navigate("SubmitLead")
                      : undefined
                }
              />
            </AppCard>
          )
        }
        ListFooterComponent={
          !canSubmit ? (
            <AppButton
              title="Check verification progress"
              variant="secondary"
              onPress={() => navigation.navigate("Profile", { tab: "basic" })}
              style={styles.footerBtn}
            />
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex1: { flex: 1 },
  list: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  headerBlock: {
    gap: 12,
    paddingBottom: 12,
  },
  kpiRow: {
    flexDirection: "row",
    gap: 10,
  },
  kpi: { flex: 1 },
  rule: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  sep: { height: 10 },
  telecaller: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  footerBtn: {
    marginTop: 16,
  },
});
