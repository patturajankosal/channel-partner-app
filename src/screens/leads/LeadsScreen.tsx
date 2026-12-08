import React, { useMemo, useState } from "react";
import { FlatList, StyleSheet, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import * as Clipboard from "expo-clipboard";
import { Copy, FileUp, Pencil, Plus, Users } from "lucide-react-native";
import { useAuth } from "../../auth/AuthContext";
import { useLeadTracker, useProtectionSettings } from "../../api/hooks";
import { LeadCard, LeadCardAction } from "../../components/leads/LeadCard";
import {
  AppButton,
  AppCard,
  AppText,
  EmptyState,
  FilterChips,
  HeaderChip,
  IconButton,
  ScreenHeader,
  SearchBar,
  SkeletonList,
  useToast,
  useTabBarInset,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeProvider";
import { isLeadActive } from "../../utils/leadPresentation";
import { LeadPermissionNotice } from "../../components/leads/LeadPermissionNotice";
import { useLeadAccess } from "../../hooks/useLeadAccess";
import type { AppStackParamList } from "../../navigation/types";
import type { TrackedLead } from "../../types/api";

type LeadFilter = "all" | "protected" | "extended" | "booked" | "ended";

function matchesFilter(l: TrackedLead, f: LeadFilter) {
  switch (f) {
    case "protected":
      return isLeadActive(l) && l.protectionStatus !== "booked" && !l.hasSiteVisit && l.protectionStatus !== "extended";
    case "extended":
      return isLeadActive(l) && l.protectionStatus !== "booked" && (l.hasSiteVisit || l.protectionStatus === "extended");
    case "booked":
      return l.protectionStatus === "booked";
    case "ended":
      return !isLeadActive(l);
    default:
      return true;
  }
}

export function LeadsScreen() {
  const { colors } = useTheme();
  const tabBarInset = useTabBarInset();
  const toast = useToast();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { token } = useAuth();
  const { initialDays, svExtensionDays } = useProtectionSettings();

  const [statusFilter, setStatusFilter] = useState<LeadFilter>("all");
  const [searchTerm, setSearchTerm] = useState("");

  // Token-authenticated query returns full partner-scoped leads with countdown & stats
  const trackerData = useLeadTracker(token);
  const allLeads = trackerData?.leads;

  const leadAccess = useLeadAccess();
  const canSubmitLeads = leadAccess.canSubmitLeads;

  const counts = useMemo(() => {
    const list = allLeads ?? [];
    return {
      all: list.length,
      protected: list.filter((l) => matchesFilter(l, "protected")).length,
      extended: list.filter((l) => matchesFilter(l, "extended")).length,
      booked: list.filter((l) => matchesFilter(l, "booked")).length,
      ended: list.filter((l) => matchesFilter(l, "ended")).length,
    };
  }, [allLeads]);

  // Server flags leads close to expiry (isExpiringSoon); no client-side day thresholds.
  const expiringCount = useMemo(
    () => (allLeads ?? []).filter((l) => l.isExpiringSoon && isLeadActive(l) && l.protectionStatus !== "booked").length,
    [allLeads],
  );

  const filteredLeads = useMemo(() => {
    if (!allLeads) return [];
    const q = searchTerm.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return allLeads
      .filter((l) => matchesFilter(l, statusFilter))
      .filter((l) => {
        if (!q) return true;
        return (
          l.leadName.toLowerCase().includes(q) ||
          (digits.length > 0 && l.mobileNumber.includes(digits)) ||
          l.preferredProjectName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Most urgent active leads first, then newest.
        const ua = isLeadActive(a) && a.protectionStatus !== "booked" ? a.daysLeft : 10_000;
        const ub = isLeadActive(b) && b.protectionStatus !== "booked" ? b.daysLeft : 10_000;
        if (ua !== ub) return ua - ub;
        return (b.createdAt ?? 0) - (a.createdAt ?? 0);
      });
  }, [allLeads, statusFilter, searchTerm]);

  const filterItems = [
    { value: "all" as const, label: "All", count: counts.all },
    { value: "protected" as const, label: "Protected", count: counts.protected },
    { value: "extended" as const, label: "Site visit done", count: counts.extended },
    { value: "booked" as const, label: "Booked", count: counts.booked },
    { value: "ended" as const, label: "Ended", count: counts.ended },
  ];

  const handleCopyMobile = async (mobile: string) => {
    await Clipboard.setStringAsync(mobile);
    toast.success("Mobile number copied");
  };

  const renderLead = ({ item }: { item: TrackedLead }) => (
    <LeadCard
      lead={item}
      svExtensionDays={svExtensionDays}
      onPress={() => navigation.navigate("LeadDetail", { leadId: item._id, lead: item })}
      actions={
        <>
          <LeadCardAction
            label="Copy"
            accessibilityLabel={`Copy ${item.leadName}'s mobile number`}
            icon={<Copy size={16} color={colors.foregroundSecondary} />}
            onPress={() => void handleCopyMobile(item.mobileNumber)}
          />
          <LeadCardAction
            label="Edit"
            accessibilityLabel={`Edit ${item.leadName}`}
            icon={<Pencil size={16} color={colors.foregroundSecondary} />}
            onPress={() => navigation.navigate("EditLead", { lead: item })}
          />
        </>
      }
    />
  );

  const filtering = Boolean(searchTerm.trim()) || statusFilter !== "all";

  return (
    <View style={[styles.screen, { backgroundColor: colors.windowBg }]}>
      <ScreenHeader
        large
        kicker="Leads"
        title="Your customers"
        subtitle="Buyers you registered and their protection"
        subtitleLines={2}
        rightAction={
          <View style={styles.headerBtns}>
            <IconButton
              variant="onBrand"
              icon={<FileUp size={19} color={colors.onHeader} />}
              onPress={() => navigation.navigate("SubmitLead", { mode: "import" })}
              disabled={!canSubmitLeads}
              accessibilityLabel="Import leads from a spreadsheet"
            />
            <AppButton
              title="New"
              variant="onBrand"
              compact
              disabled={!canSubmitLeads}
              icon={<Plus size={16} color="#0B61CA" />}
              onPress={() => navigation.navigate("SubmitLead", { mode: "manual" })}
              accessibilityLabel="Submit a new lead"
            />
          </View>
        }
      >
        {allLeads ? (
          <View style={styles.headerChips}>
            <HeaderChip label={`${counts.all} ${counts.all === 1 ? "lead" : "leads"}`} />
            <HeaderChip label={`${counts.protected + counts.extended} protected`} dotColor="#4ADE80" />
            {expiringCount > 0 ? <HeaderChip label={`${expiringCount} expiring soon`} dotColor="#FCD34D" /> : null}
          </View>
        ) : null}
      </ScreenHeader>

      <View style={styles.controls}>
        <SearchBar value={searchTerm} onChangeText={setSearchTerm} placeholder="Search name, mobile or project" />
        <FilterChips items={filterItems} selected={statusFilter} onSelect={setStatusFilter} />
        <LeadPermissionNotice onOpenDocuments={() => navigation.navigate("Documents")} />
      </View>

      {allLeads === undefined ? (
        <View style={styles.pad16}>
          <SkeletonList count={4} />
        </View>
      ) : (
        <FlatList
          data={filteredLeads}
          keyExtractor={(item) => item._id}
          renderItem={renderLead}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[styles.listContent, { paddingBottom: tabBarInset }]}
          ItemSeparatorComponent={() => <View style={styles.sep} />}
          ListHeaderComponent={
            filtering && filteredLeads.length > 0 ? (
              <AppText variant="caption" tone="secondary" style={styles.resultCount}>
                {filteredLeads.length} of {counts.all} leads
              </AppText>
            ) : undefined
          }
          ListEmptyComponent={
            <AppCard>
              <EmptyState
                icon={<Users size={22} color={colors.foregroundMuted} />}
                title={filtering ? "No matching leads" : "No leads yet"}
                description={
                  filtering
                    ? "Try a different name, number or filter."
                    : `Register a customer before their site visit to protect them for ${initialDays} days.`
                }
                actionLabel={filtering ? "Clear search and filters" : canSubmitLeads ? "Submit your first lead" : undefined}
                onAction={
                  filtering
                    ? () => {
                        setSearchTerm("");
                        setStatusFilter("all");
                      }
                    : canSubmitLeads
                      ? () => navigation.navigate("SubmitLead", { mode: "manual" })
                      : undefined
                }
              />
            </AppCard>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  headerBtns: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  controls: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 10,
  },
  pad16: { padding: 16 },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  sep: { height: 10 },
  resultCount: {
    marginBottom: 8,
  },
});
